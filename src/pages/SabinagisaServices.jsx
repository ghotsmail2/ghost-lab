import React from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllPages } from '../lib/fetchAllPages.js'
import { MenuLayoutEditor } from './MenuLayoutEditor.jsx'
import { matchesMenuSearch, showsInNewBill } from './MenuVisibility.jsx'

const categories = ['SET', 'Food', 'Drinks', 'Dessert', 'Cigarettes']
const blankMenu = { name: '', category: '', price: '', image_url: '', show_in_new_bill: false, loyalty_eligible: false }
const money = value => `¥${Number(value).toLocaleString()}`
const includeAll = () => true
const menuCollator = new Intl.Collator(['th', 'en'], { numeric: true, sensitivity: 'base' })
const menuColumns = [
  { key: 'name', label: 'เมนู', value: service => service.name },
  { key: 'category', label: 'หมวด', value: service => service.category },
  { key: 'price', label: 'ราคา', value: service => Number(service.price) },
  { key: 'visibility', label: 'New Bill', value: service => Number(!showsInNewBill(service)) },
  { key: 'materials', label: 'วัตถุดิบ', value: (service, counts) => counts[service.id] },
]

function MenuDetails({ draft, onChange, onSave, onCancel, onDelete, busy }) {
  const file = draft.file
  const [preview, setPreview] = React.useState('')
  React.useEffect(() => {
    if (!file) { setPreview(''); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function change(event) {
    const { name, type, value, checked } = event.target
    onChange({ [name]: type === 'checkbox' ? checked : value })
  }

  return <form onSubmit={onSave} className="sabi-services__form">
    <fieldset disabled={busy}>
      <div className="sabi-services__photo-row">
        <span className="sabi-services__photo">{preview || draft.image_url ? <img src={preview || draft.image_url} alt="" /> : 'ไม่มีรูป'}</span>
        <label>รูปเมนู<input type="file" accept="image/*" onChange={event => {
          const next = event.target.files?.[0]
          if (next) onChange({ file: next, uploadedImage: '' })
        }} /></label>
      </div>
      <label>ชื่อเมนู<input className="input" name="name" required value={draft.name} onChange={change} /></label>
      <div className="sabi-services__pair">
        <label>หมวดหมู่<input className="input" name="category" list="sabi-services-categories" required value={draft.category} onChange={change} />
          <datalist id="sabi-services-categories">{categories.map(category => <option key={category} value={category} />)}</datalist></label>
        <label>ราคา (¥)<input className="input font-mono" name="price" type="number" required min="0" step="1" value={draft.price} onChange={change} /></label>
      </div>
      <div className="sabi-services__switches">
        <label><span><strong>แสดงใน New Bill</strong><small>เปิดให้เลือกเมนูนี้ตอนลงบิล</small></span><input type="checkbox" role="switch" name="show_in_new_bill" checked={showsInNewBill(draft)} onChange={change} /></label>
        <label><strong>นับซ่อม (MT Loyalty)</strong><input type="checkbox" role="switch" name="loyalty_eligible" checked={Boolean(draft.loyalty_eligible)} onChange={change} /></label>
      </div>
    </fieldset>
    <div className="sabi-services__actions">
      {onDelete && <button type="button" className="btn sabi-services__delete" disabled={busy} onClick={onDelete}>ลบเมนู</button>}
      <button type="button" className="btn" disabled={busy} onClick={onCancel}>ยกเลิก</button>
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกเมนู'}</button>
    </div>
  </form>
}

export default function SabinagisaServices({ branch, onMenuLayoutSaved, onCatalogCount, MaterialsEditor, filterService = includeAll }) {
  const [services, setServices] = React.useState([])
  const [counts, setCounts] = React.useState({})
  const [loading, setLoading] = React.useState(true)
  const [loadError, setLoadError] = React.useState('')
  const [retry, setRetry] = React.useState(0)
  const [search, setSearch] = React.useState('')
  const [category, setCategory] = React.useState('')
  const [visibility, setVisibility] = React.useState('')
  const [sort, setSort] = React.useState(null)
  const [id, setId] = React.useState(null)
  const [draft, setDraft] = React.useState(null)
  const [tab, setTab] = React.useState('details')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const editor = React.useRef(null)
  const selected = services.find(service => service.id === id)
  const availableCategories = [...new Set(services.map(service => service.category))].sort()
  const matching = services.filter(service => matchesMenuSearch(service, search) && (!category || service.category === category)
    && (!visibility || showsInNewBill(service) === (visibility === 'visible')))
  if (sort) {
    const direction = sort.direction === 'ascending' ? 1 : -1
    matching.sort((first, second) => {
      const a = sort.column.value(first, counts)
      const b = sort.column.value(second, counts)
      if (a == null) return b == null ? 0 : 1
      if (b == null) return -1
      return direction * (typeof a === 'number' ? a - b : menuCollator.compare(a, b))
    })
  }

  React.useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setLoadError('')
      try {
        const rows = await fetchAllPages(supabase.from('services').select('*').eq('branch_id', branch.id).eq('active', true)
          .order('category').order('name').order('id'))
        if (!active) return
        const catalog = rows.filter(filterService)
        setServices(catalog)
        onCatalogCount(catalog.length)
        choose(catalog[0])
        try {
          const materials = await fetchAllPages(supabase.from('service_materials').select('service_id,service:services!inner(branch_id)')
            .eq('service.branch_id', branch.id).order('id'))
          if (active) setCounts(materials.reduce((result, row) => {
            result[row.service_id] = (result[row.service_id] || 0) + 1
            return result
          }, Object.fromEntries(catalog.map(service => [service.id, 0]))))
        } catch (problem) {
          if (active) setLoadError(`โหลดจำนวนวัตถุดิบไม่สำเร็จ: ${problem.message}`)
        }
      } catch (problem) {
        if (active) setLoadError(`โหลดรายการเมนูไม่สำเร็จ: ${problem.message}`)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false }
  }, [branch.id, retry])

  function choose(service, nextTab = 'details') {
    setId(service?.id || null)
    setDraft(service ? { ...service } : null)
    setTab(nextTab)
    setError('')
    setNotice('')
  }

  function openEditor(service, nextTab) {
    if (busy || loading) return
    choose(service, nextTab)
    editor.current?.focus()
  }

  function sortBy(column) {
    setSort(current => ({
      column,
      direction: current?.column === column && current.direction === 'ascending' ? 'descending' : 'ascending',
    }))
  }

  async function upload(file) {
    if (!file.type.startsWith('image/')) throw new Error('กรุณาเลือกไฟล์รูปภาพ')
    if (file.size > 5 * 1024 * 1024) throw new Error('รูปต้องมีขนาดไม่เกิน 5 MB')
    const extension = file.name.split('.').pop().replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png'
    const path = `${branch.key}/${id || 'menu'}-${crypto.randomUUID()}.${extension}`
    const bucket = supabase.storage.from('service-images')
    const { error: uploadError } = await bucket.upload(path, file, { cacheControl: '3600', contentType: file.type, upsert: false })
    if (uploadError) throw uploadError
    return bucket.getPublicUrl(path).data.publicUrl
  }

  async function save(event) {
    event.preventDefault()
    if (busy) return
    const price = Number(draft.price)
    if (!draft.name.trim() || !draft.category.trim() || draft.price === '' || !Number.isInteger(price) || price < 0 || price > 2147483647) {
      setError('ตรวจชื่อ หมวดหมู่ และราคาเมนู'); return
    }
    setBusy(true); setError(''); setNotice('')
    try {
      let image = draft.uploadedImage || draft.image_url
      if (draft.file && !draft.uploadedImage) {
        image = await upload(draft.file)
        setDraft(current => ({ ...current, uploadedImage: image }))
      }
      const fields = { name: draft.name.trim(), category: draft.category.trim(), price,
        show_in_new_bill: showsInNewBill(draft), loyalty_eligible: Boolean(draft.loyalty_eligible), image_url: image || null }
      const query = id ? supabase.from('services').update(fields).eq('branch_id', branch.id).eq('id', id)
        : supabase.from('services').insert({ ...fields, branch_id: branch.id, active: true })
      const { data, error: saveError } = await query.select('*').single()
      if (saveError) throw saveError
      const next = id ? services.map(service => service.id === id ? data : service) : [data, ...services]
      const catalog = next.filter(filterService)
      setServices(catalog)
      onCatalogCount(catalog.length)
      if (!id) setCounts(current => ({ ...current, [data.id]: 0 }))
      choose(data)
      setNotice('บันทึกเมนูแล้ว')
    } catch (problem) { setError(`บันทึกเมนูไม่สำเร็จ: ${problem.message}`) }
    finally { setBusy(false) }
  }

  async function remove() {
    if (busy || !id || !window.confirm(`ลบเมนู ${selected.name}?`)) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: removeError } = await supabase.from('services').delete().eq('branch_id', branch.id).eq('id', id).select('id').single()
      if (removeError) throw removeError
      const next = services.filter(service => service.id !== id)
      setServices(next)
      onCatalogCount(next.length)
      choose(next[0])
      setNotice('ลบเมนูแล้ว')
    } catch (problem) { setError(`ลบเมนูไม่สำเร็จ: ${problem.message}`) }
    finally { setBusy(false) }
  }

  return <section className="sabi-services" aria-label="Services SABINAGISA">
    <header className="sabi-services__heading">
      <div><h2>จัดการเมนูร้าน</h2><p>แสดงใน New Bill {services.filter(showsInNewBill).length} จาก {services.length} เมนู</p></div>
      <button type="button" className="btn btn-primary" disabled={busy || loading} onClick={() => { openEditor(); setDraft({ ...blankMenu }) }}>+ เพิ่มเมนู</button>
    </header>
    {loadError && <div className="sabi-services__feedback" role="alert">{loadError} <button type="button" className="btn" disabled={busy || loading} onClick={() => setRetry(value => value + 1)}>โหลดอีกครั้ง</button></div>}
    <div className="sabi-services__layout">
      <section className="panel sabi-services__panel" aria-label="รายการเมนู">
        <div className="sabi-services__bar"><div><h3>รายการเมนู</h3><small>พบ {matching.length} จาก {services.length} เมนู</small></div><button type="button" className="btn" disabled={busy || loading} onClick={() => { setTab('sets'); editor.current?.focus() }}>จัดเซ็ตและลำดับ ALL</button></div>
        <div className="sabi-services__filters">
          <input className="input" type="search" aria-label="ค้นหาเมนู" placeholder="ค้นหาชื่อหรือหมวดหมู่…" value={search} onChange={event => setSearch(event.target.value)} />
          <select className="input" aria-label="หมวดหมู่" value={category} onChange={event => setCategory(event.target.value)}><option value="">ทุกหมวด</option>{availableCategories.map(value => <option key={value}>{value}</option>)}</select>
          <select className="input" aria-label="สถานะ New Bill" value={visibility} onChange={event => setVisibility(event.target.value)}><option value="">ทุกสถานะ</option><option value="visible">แสดงใน New Bill</option><option value="hidden">ซ่อนจาก New Bill</option></select>
        </div>
        <div className="sabi-services__table-wrap"><table>
          <thead><tr>{menuColumns.map(column => {
            const direction = sort?.column === column ? sort.direction : undefined
            return <th key={column.key} scope="col" aria-sort={direction}>
              <button type="button" className="sabi-services__sort-button" onClick={() => sortBy(column)}>
                {column.label}<span aria-hidden="true">{direction === 'ascending' ? '↑' : direction === 'descending' ? '↓' : '↕'}</span>
              </button>
            </th>
          })}</tr></thead>
          <tbody className={busy || loading ? undefined : 'sabi-services__clickable-rows'}>{matching.map(service => <tr key={service.id} className={service.id === id ? 'is-selected' : undefined} onClick={() => openEditor(service)}>
            <td><button type="button" className="sabi-services__row-button" aria-current={service.id === id ? 'true' : undefined} disabled={busy || loading}><span>{service.image_url && <img src={service.image_url} alt="" loading="lazy" />}</span>{service.name}</button></td>
            <td>{service.category}</td><td className="font-mono">{money(service.price)}</td>
            <td><span className={`sabi-services__badge${showsInNewBill(service) ? ' is-visible' : ''}`}>{showsInNewBill(service) ? 'แสดง' : 'ซ่อน'}</span></td>
            <td onClick={event => { event.stopPropagation(); openEditor(service, 'materials') }}>
              <button type="button" className="btn sabi-services__materials-link" aria-label={`วัตถุดิบ ${service.name}`} disabled={busy || loading}>{counts[service.id] ?? '—'}</button>
            </td>
          </tr>)}</tbody>
        </table></div>
        {!matching.length && <p className="sabi-services__empty">{loading ? 'กำลังโหลด…' : services.length ? 'ไม่พบเมนูที่ตรงกับตัวกรอง' : 'ยังไม่มีเมนู'}</p>}
      </section>
      <section className="panel sabi-services__panel" aria-label="ตัวแก้ไขเมนู" ref={editor} tabIndex={-1}>
        <div className="sabi-services__bar"><div><small>{tab === 'sets' ? 'ตั้งค่าแคตตาล็อก' : selected ? 'แก้ไขเมนู' : 'เมนูใหม่'}</small><h3>{tab === 'sets' ? 'จัดเซ็ตและลำดับเมนู' : selected?.name || 'เพิ่มเมนู'}</h3></div></div>
        <div className="sabi-services__tabs" aria-label="ส่วนแก้ไข">{[['details','ข้อมูลเมนู'],['materials','วัตถุดิบ'],['sets','จัดเซ็ตและลำดับ']].map(([key, label]) =>
          <button key={key} type="button" disabled={busy || loading} aria-pressed={tab === key} onClick={() => { setError(''); setNotice(''); setTab(key) }}>{label}</button>)}</div>
        {error && <p className="sabi-services__feedback" role="alert">{error}</p>}
        {notice && <p className="sabi-services__feedback" role="status">{notice}</p>}
        {tab === 'details' && (draft ? <MenuDetails key={id || 'new'} draft={draft} onChange={fields => setDraft(current => ({ ...current, ...fields }))}
          onSave={save} onCancel={() => choose(selected)} onDelete={selected ? remove : undefined} busy={busy || loading} /> : <p className="sabi-services__empty">เลือกเมนูจากรายการ หรือกดเพิ่มเมนู</p>)}
        {tab === 'materials' && (selected ? <div className="sabi-services__body"><MaterialsEditor key={id} branch={branch} service={selected} onSaved={count => {
          setCounts(current => ({ ...current, [id]: count })); setNotice('บันทึกวัตถุดิบแล้ว')
        }} /></div> : <p className="sabi-services__empty">บันทึกเมนูก่อนเพิ่มวัตถุดิบ</p>)}
        {tab === 'sets' && <div className="sabi-services__body"><MenuLayoutEditor embedded branch={branch} services={services} loading={loading} onSaved={(layout, materials) => {
          onMenuLayoutSaved(layout)
          setCounts(current => ({ ...current, ...Object.fromEntries(materials.map(({ serviceId, materials: rows }) => [serviceId, rows.length])) }))
        }} /></div>}
      </section>
    </div>
  </section>
}
