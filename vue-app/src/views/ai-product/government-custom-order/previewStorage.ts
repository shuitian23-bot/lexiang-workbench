import type { ImageOption, OptionId, OrderProduct, Position } from './configuration'
import { isPocSandbox } from '@/config/runtimeMode'
import { POC_STORAGE_PREFIX } from '@/services/pocIsolation'

type PreviewImage = { name: string; file: Blob; position: Position }

export type ProductDetailSnapshot = {
  product: OrderProduct | null
  lenovoId?: string
  startsAt?: string
  expiresAt?: string
  customer: string
  selected: OptionId[]
  engraving: string
  font: string
  artwork: Record<ImageOption, PreviewImage | null>
}

type SavedDraft = ProductDetailSnapshot & { draftVersion?: string }

type SavedPreview = {
  createdAt: number
  snapshot: ProductDetailSnapshot
}

export const mall = '联想商城'
export const fa = '联想商用FA'
export const productGroup = 'ThinkPad产品组'
export const operator = 'IT-00001（演示）'
export const reviewLabels = { pending: '待审核', approved: '已通过', rejected: '已驳回' }
export const listingLabels = { new: '新建', enabled: '启用', disabled: '停用', expired: '过期' }
type ListingState = keyof typeof listingLabels
type StoredListing = 'enabled' | 'disabled' | 'pending_publish' | 'published' | 'delisted'

export type OrderRecord = {
  id: string
  snapshot: ProductDetailSnapshot
  status: keyof typeof reviewLabels
  snapshotRevision?: string
  listing?: StoredListing
  submittedAt: string
  listingChangedAt?: string
  firstListedAt?: string
  updatedAt?: string
}

export function listingState(record: OrderRecord, now = Date.now()): ListingState {
  if (record.listing === 'disabled' || record.listing === 'delisted') return 'disabled'
  if (record.listing === 'enabled' || record.listing === 'published') {
    return Date.parse(record.snapshot.expiresAt || '') <= now ? 'expired' : 'enabled'
  }
  return 'new'
}

export function listingTime(record: OrderRecord) {
  if (record.listingChangedAt) return record.listingChangedAt
  return record.listing === 'published' || record.listing === 'delisted' ? record.updatedAt || record.firstListedAt : undefined
}

const storeName = 'previews'
const databaseName = (isPocSandbox ? POC_STORAGE_PREFIX : '') + 'government-custom-product-preview'
const drafts = 'drafts'
const records = 'records'
const draftKey = 'sales-draft'
const lifetime = 24 * 60 * 60 * 1000

function openPreviewDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 2)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName).createIndex('createdAt', 'createdAt')
      db.createObjectStore(drafts)
      db.createObjectStore(records, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function saveProductDetailPreview(id: string, snapshot: ProductDetailSnapshot, saveDraft = true) {
  const db = await openPreviewDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([storeName, drafts], 'readwrite')
      const store = transaction.objectStore(storeName)
      const now = Date.now()
      const expired = store.index('createdAt').openCursor(IDBKeyRange.upperBound(now - lifetime))
      expired.onsuccess = () => {
        const cursor = expired.result
        if (!cursor) return
        cursor.delete()
        cursor.continue()
      }
      store.put({ createdAt: now, snapshot } satisfies SavedPreview, id)
      if (saveDraft) transaction.objectStore(drafts).put({ ...snapshot, draftVersion: id } satisfies SavedDraft, draftKey)
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}

export async function loadProductDetailPreview(id: string) {
  const db = await openPreviewDatabase()
  try {
    const saved = await new Promise<SavedPreview | undefined>((resolve, reject) => {
      const request = db.transaction(storeName).objectStore(storeName).get(id)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return saved && Date.now() - saved.createdAt < lifetime ? saved.snapshot : undefined
  } finally {
    db.close()
  }
}

async function read<T>(store: string, requestFor: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openPreviewDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = requestFor(db.transaction(store).objectStore(store))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

export const hasOrderDraft = () => read(drafts, store => store.count(draftKey)).then(count => count > 0)
export const loadOrderDraft = () => read<SavedDraft | undefined>(drafts, store => store.get(draftKey))
export const loadOrderRecords = () => read<OrderRecord[]>(records, store => store.getAll())
export const loadOrderRecord = (id: string) => read<OrderRecord | undefined>(records, store => store.get(id))

async function write(stores: string[], apply: (transaction: IDBTransaction) => void) {
  const db = await openPreviewDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(stores, 'readwrite')
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
      apply(transaction)
    })
  } finally {
    db.close()
  }
}

export async function submitOrder(snapshot: ProductDetailSnapshot, draftVersion?: string | null) {
  const id = crypto.randomUUID()
  const record: OrderRecord = { id, snapshot, status: 'pending', submittedAt: new Date().toISOString() }
  await write([records, drafts], transaction => {
    transaction.objectStore(records).add(record)
    if (draftVersion === undefined) return
    const store = transaction.objectStore(drafts)
    const request = store.get(draftKey)
    request.onsuccess = () => {
      const saved = request.result as SavedDraft | undefined
      if (saved && (saved.draftVersion ?? null) === draftVersion) store.delete(draftKey)
    }
  })
  return id
}

export async function editOrder(id: string, snapshot: ProductDetailSnapshot) {
  let saved = false
  await write([records], transaction => {
    const store = transaction.objectStore(records)
    const request = store.get(id)
    request.onsuccess = () => {
      const record = request.result as OrderRecord | undefined
      if (!record) return
      store.put({ ...record, snapshot, snapshotRevision: crypto.randomUUID(), listingChangedAt: listingTime(record), updatedAt: new Date().toISOString() })
      saved = true
    }
  })
  if (!saved) throw new Error('原记录不存在。')
  return id
}

type OrderAction = 'approved' | 'rejected' | 'enabled' | 'disabled'

export async function updateOrders(ids: string[], action: OrderAction) {
  let updated = 0
  await write([records], transaction => {
    const store = transaction.objectStore(records)
    const now = new Date().toISOString()
    for (const id of ids) {
      const request = store.get(id)
      request.onsuccess = () => {
        const record = request.result as OrderRecord | undefined
        if (!record) return
        if (action === 'approved' || action === 'rejected') {
          if (record.status !== 'pending') return
          record.listingChangedAt = listingTime(record)
          record.status = action
        } else {
          const status = listingState(record)
          if (status === action || (status === 'expired' && action === 'enabled')) return
          record.listing = action
          record.listingChangedAt = now
        }
        record.updatedAt = now
        store.put(record)
        updated += 1
      }
    }
  })
  return updated
}
