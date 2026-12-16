import { initialModels, initialProducts, type CustomProduct, type ModelRecord } from './catalogData'
import { isPocSandbox } from '@/config/runtimeMode'
import { POC_STORAGE_PREFIX } from '@/services/pocIsolation'

const databaseName = (isPocSandbox ? POC_STORAGE_PREFIX : '') + 'private-customization-catalog'

type Catalog = { products: CustomProduct; models: ModelRecord }

function openCatalog() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      const products = db.createObjectStore('products', { keyPath: 'id' })
      const models = db.createObjectStore('models', { keyPath: 'id' })
      initialProducts.forEach(row => products.add(row))
      initialModels.forEach(row => models.add(row))
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function readCatalog<K extends keyof Catalog>(name: K) {
  const db = await openCatalog()
  try {
    return await new Promise<Catalog[K][]>((resolve, reject) => {
      const request = db.transaction(name).objectStore(name).getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

export async function changeCatalog<K extends keyof Catalog>(name: K, changes: Catalog[K][], remove: string[] = []) {
  const db = await openCatalog()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(name, 'readwrite')
      const store = transaction.objectStore(name)
      store.transaction.oncomplete = () => resolve()
      store.transaction.onabort = () => reject(transaction.error)
      changes.forEach(row => store.put(row))
      remove.forEach(id => store.delete(id))
    })
  } finally {
    db.close()
  }
}
