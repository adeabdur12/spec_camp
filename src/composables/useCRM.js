import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import * as XLSX from 'xlsx'
import { leadService } from '../services/leadService'

const STATUS_LABELS = {
  belum_dihubungi: 'Belum Dihubungi',
  sudah_dihubungi: 'Sudah Dihubungi',
  tertarik: 'Tertarik',
  negosiasi: 'Negosiasi',
  deal: 'Deal',
  tidak_tertarik: 'Tidak Tertarik'
}
const PRIORITY_LABELS = { high: 'Tinggi', medium: 'Sedang', low: 'Rendah' }
const CATEGORY_LABELS = {
  sekolah: 'Sekolah',
  perusahaan: 'Perusahaan',
  komunitas: 'Komunitas',
  instansi: 'Instansi',
  lainnya: 'Lainnya'
}

const fmtExportDate = (d) => {
  if (!d) return '-'
  return String(d).split('T')[0].split('-').reverse().join('/')
}

const EXPORT_HEADERS = [
  'No', 'Nama Instansi', 'Kategori', 'Jenis', 'Alamat', 'Kecamatan',
  'Telepon', 'WhatsApp', 'Email', 'PIC', 'Jabatan',
  'Estimasi Pax', 'Paket', 'Sudah DP', 'Nominal DP', 'Status', 'Prioritas',
  'Tgl Follow-up', 'Check-in', 'Check-out', 'Terakhir Dihubungi',
  'Google Maps', 'Facebook', 'Instagram', 'TikTok',
  'Catatan', 'Dibuat Oleh', 'Tanggal Dibuat'
]

const EXPORT_COL_WIDTHS = [
  { wch: 5 }, { wch: 26 }, { wch: 12 }, { wch: 12 }, { wch: 30 }, { wch: 14 },
  { wch: 14 }, { wch: 14 }, { wch: 22 }, { wch: 18 }, { wch: 14 },
  { wch: 10 }, { wch: 18 }, { wch: 10 }, { wch: 14 }, { wch: 16 }, { wch: 10 },
  { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 14 },
  { wch: 24 }, { wch: 20 }, { wch: 20 }, { wch: 20 },
  { wch: 30 }, { wch: 16 }, { wch: 12 }
]

export function useCRM() {
  const loading = ref(true)
  const saving = ref(false)
  const exporting = ref(false)
  const leads = ref([])
  const stats = ref(null)
  const followUps = ref({ overdue: [], today: [], thisWeek: [] })

  // Filters
  const activeTab = ref('leads')
  const search = ref('')
  const statusFilter = ref('all')
  const categoryFilter = ref('all')
  const priorityFilter = ref('all')

  // Pagination
  const currentPage = ref(1)
  const itemsPerPage = ref(20)
  const totalItems = ref(0)
  const totalPages = ref(0)

  // UI state
  const showModal = ref(false)
  const showImportModal = ref(false)
  const showDrawer = ref(false)
  const selectedLead = ref(null)
  const editingLead = ref(null)
  const showConfirm = ref(false)
  const confirmTitle = ref('')
  const confirmMessage = ref('')
  const itemToDelete = ref(null)
  const formError = ref('')

  // Form
  const initialForm = {
    category: 'sekolah',
    name: '',
    type: '',
    address: '',
    district: '',
    phone: '',
    whatsapp: '',
    email: '',
    contactPerson: '',
    contactRole: '',
    googleMapsUrl: '',
    facebookUrl: '',
    instagramUrl: '',
    tiktokUrl: '',
    status: 'belum_dihubungi',
    priority: 'medium',
    estimatedPax: '',
    interestedPackage: '',
    nextFollowUpDate: '',
    plannedCheckInDate: '',
    plannedCheckOutDate: '',
    dpPaid: false,
    dpAmount: '',
    notes: ''
  }
  const form = ref({ ...initialForm })

  const fetchLeads = async () => {
    loading.value = true
    try {
      const res = await leadService.getAll({
        page: currentPage.value,
        limit: itemsPerPage.value,
        status: statusFilter.value !== 'all' ? statusFilter.value : undefined,
        category: categoryFilter.value !== 'all' ? categoryFilter.value : undefined,
        priority: priorityFilter.value !== 'all' ? priorityFilter.value : undefined,
        search: search.value || undefined
      })
      leads.value = res.data || []
      if (res.pagination) {
        totalItems.value = res.pagination.total
        totalPages.value = res.pagination.totalPages
      }
    } catch (err) {
      console.error('Gagal mengambil data leads:', err)
      if (leads.value.length === 0) leads.value = []
    } finally {
      loading.value = false
    }
  }

  const fetchStats = async () => {
    try {
      const res = await leadService.getStats()
      stats.value = res.data
    } catch (err) {
      console.error('Gagal mengambil statistik:', err)
    }
  }

  const fetchFollowUps = async () => {
    try {
      const res = await leadService.getFollowUps()
      followUps.value = res.data
    } catch (err) {
      console.error('Gagal mengambil data follow-up:', err)
    }
  }

  const exportExcel = async () => {
    exporting.value = true
    try {
      const res = await leadService.getAll({
        status: statusFilter.value !== 'all' ? statusFilter.value : undefined,
        category: categoryFilter.value !== 'all' ? categoryFilter.value : undefined,
        priority: priorityFilter.value !== 'all' ? priorityFilter.value : undefined,
        search: search.value || undefined,
        limit: 100000
      })
      const all = res.data || []

      const filterParts = [
        `Status: ${statusFilter.value === 'all' ? 'Semua' : STATUS_LABELS[statusFilter.value] || statusFilter.value}`,
        `Kategori: ${categoryFilter.value === 'all' ? 'Semua' : CATEGORY_LABELS[categoryFilter.value] || categoryFilter.value}`,
        `Prioritas: ${priorityFilter.value === 'all' ? 'Semua' : PRIORITY_LABELS[priorityFilter.value] || priorityFilter.value}`
      ]
      if (search.value) filterParts.push(`Pencarian: "${search.value}"`)

      const printedAt = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
      const rows = [
        ['DATA LEADS — CRM MARKETING SPEC CAMP'],
        [filterParts.join('   |   ')],
        [`Dicetak: ${printedAt}   |   Jumlah Data: ${all.length} lead`],
        [],
        [...EXPORT_HEADERS]
      ]

      all.forEach((lead, i) => {
        rows.push([
          i + 1,
          lead.name || '-',
          CATEGORY_LABELS[lead.category] || lead.category || '-',
          lead.type || '-',
          lead.address || '-',
          lead.district || '-',
          lead.phone || '-',
          lead.whatsapp || '-',
          lead.email || '-',
          lead.contactPerson || '-',
          lead.contactRole || '-',
          lead.estimatedPax ?? '-',
          lead.interestedPackage || '-',
          lead.dpPaid ? 'Ya' : 'Tidak',
          lead.dpPaid && lead.dpAmount ? Number(lead.dpAmount) : '-',
          STATUS_LABELS[lead.status] || lead.status || '-',
          PRIORITY_LABELS[lead.priority] || lead.priority || '-',
          fmtExportDate(lead.nextFollowUpDate),
          fmtExportDate(lead.plannedCheckInDate),
          fmtExportDate(lead.plannedCheckOutDate),
          fmtExportDate(lead.lastContactedAt),
          lead.googleMapsUrl || '-',
          lead.facebookUrl || '-',
          lead.instagramUrl || '-',
          lead.tiktokUrl || '-',
          lead.notes || '-',
          lead.creator?.name || '-',
          fmtExportDate(lead.createdAt)
        ])
      })

      const colCount = EXPORT_HEADERS.length
      const ws = XLSX.utils.aoa_to_sheet(rows)
      ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: colCount - 1 } },
        { s: { r: 2, c: 0 }, e: { r: 2, c: colCount - 1 } }
      ]
      ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 4, c: 0 }, e: { r: 4, c: colCount - 1 } }) }
      ws['!cols'] = EXPORT_COL_WIDTHS

      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'Leads')

      const nameParts = ['leads']
      if (statusFilter.value !== 'all') nameParts.push(statusFilter.value)
      if (categoryFilter.value !== 'all') nameParts.push(categoryFilter.value)
      if (priorityFilter.value !== 'all') nameParts.push(priorityFilter.value)
      nameParts.push(new Date().toISOString().split('T')[0])
      XLSX.writeFile(wb, `${nameParts.join('-')}.xlsx`)
    } catch (err) {
      console.error('Gagal export Excel:', err)
    } finally {
      exporting.value = false
    }
  }

  const openModal = (lead = null) => {
    formError.value = ''
    if (lead) {
      editingLead.value = lead
      form.value = {
        category: lead.category || 'sekolah',
        name: lead.name || '',
        type: lead.type || '',
        address: lead.address || '',
        district: lead.district || '',
        phone: lead.phone || '',
        whatsapp: lead.whatsapp || '',
        email: lead.email || '',
        contactPerson: lead.contactPerson || '',
        contactRole: lead.contactRole || '',
        googleMapsUrl: lead.googleMapsUrl || '',
        facebookUrl: lead.facebookUrl || '',
        instagramUrl: lead.instagramUrl || '',
        tiktokUrl: lead.tiktokUrl || '',
        status: lead.status || 'belum_dihubungi',
        priority: lead.priority || 'medium',
        estimatedPax: lead.estimatedPax || '',
        interestedPackage: lead.interestedPackage || '',
        nextFollowUpDate: lead.nextFollowUpDate ? new Date(lead.nextFollowUpDate).toISOString().split('T')[0] : '',
        plannedCheckInDate: lead.plannedCheckInDate ? new Date(lead.plannedCheckInDate).toISOString().split('T')[0] : '',
        plannedCheckOutDate: lead.plannedCheckOutDate ? new Date(lead.plannedCheckOutDate).toISOString().split('T')[0] : '',
        dpPaid: !!lead.dpPaid,
        dpAmount: lead.dpAmount != null && lead.dpAmount !== '' ? Number(lead.dpAmount) : '',
        notes: lead.notes || ''
      }
    } else {
      editingLead.value = null
      form.value = { ...initialForm }
    }
    showModal.value = true
  }

  const closeModal = () => {
    showModal.value = false
    editingLead.value = null
    formError.value = ''
  }

  const saveLead = async () => {
    saving.value = true
    formError.value = ''
    try {
      const payload = {
        ...form.value,
        estimatedPax: form.value.estimatedPax ? Number(form.value.estimatedPax) : null,
        dpPaid: !!form.value.dpPaid,
        dpAmount: form.value.dpPaid && form.value.dpAmount ? Number(form.value.dpAmount) : null,
        nextFollowUpDate: form.value.nextFollowUpDate || null,
        plannedCheckInDate: form.value.plannedCheckInDate || null,
        plannedCheckOutDate: form.value.plannedCheckOutDate || null
      }
      if (editingLead.value) {
        await leadService.update(editingLead.value.id, payload)
      } else {
        await leadService.create(payload)
      }
      await fetchLeads()
      await fetchStats()
      closeModal()
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'Gagal menyimpan lead'
      formError.value = msg
    } finally {
      saving.value = false
    }
  }

  const deleteLead = (lead) => {
    itemToDelete.value = lead
    confirmTitle.value = 'Hapus Lead'
    confirmMessage.value = `Apakah Anda yakin ingin menghapus "${lead.name}"? Semua catatan interaksi juga akan dihapus.`
    showConfirm.value = true
  }

  const executeDelete = async () => {
    if (!itemToDelete.value) return
    try {
      await leadService.delete(itemToDelete.value.id)
      await fetchLeads()
      await fetchStats()
    } catch (err) {
      console.error('Gagal menghapus lead:', err)
    } finally {
      showConfirm.value = false
      itemToDelete.value = null
    }
  }

  const openDrawer = (lead) => {
    selectedLead.value = lead
    showDrawer.value = true
  }

  const closeDrawer = () => {
    showDrawer.value = false
    selectedLead.value = null
  }

  const goToPage = (page) => {
    if (page >= 1 && page <= totalPages.value) {
      currentPage.value = page
      fetchLeads()
    }
  }

  const nextPage = () => goToPage(currentPage.value + 1)
  const prevPage = () => goToPage(currentPage.value - 1)

  const openWhatsApp = (phone) => {
    if (!phone) return
    const clean = phone.replace(/[^0-9]/g, '')
    const formatted = clean.startsWith('62') ? clean : `62${clean.startsWith('0') ? clean.slice(1) : clean}`
    window.open(`https://wa.me/${formatted}`, '_blank')
  }

  // Watchers
  let searchTimer = null
  watch(search, () => {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(() => {
      currentPage.value = 1
      fetchLeads()
    }, 400)
  })

  watch([statusFilter, categoryFilter, priorityFilter], () => {
    currentPage.value = 1
    fetchLeads()
  })

  onMounted(() => {
    fetchLeads()
    fetchStats()
    fetchFollowUps()
  })

  onUnmounted(() => {
    clearTimeout(searchTimer)
  })

  return {
    loading,
    saving,
    exporting,
    leads,
    stats,
    followUps,
    activeTab,
    search,
    statusFilter,
    categoryFilter,
    priorityFilter,
    currentPage,
    itemsPerPage,
    totalItems,
    totalPages,
    showModal,
    showImportModal,
    showDrawer,
    selectedLead,
    editingLead,
    showConfirm,
    confirmTitle,
    confirmMessage,
    form,
    formError,
    fetchLeads,
    fetchStats,
    fetchFollowUps,
    exportExcel,
    openModal,
    closeModal,
    saveLead,
    deleteLead,
    executeDelete,
    openDrawer,
    closeDrawer,
    goToPage,
    nextPage,
    prevPage,
    openWhatsApp
  }
}
