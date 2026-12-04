import { Directory, File, Paths } from 'expo-file-system'
import * as Crypto from 'expo-crypto'
import {
  createPackageFileStorage,
  type PackageFiles,
} from './packageFileStorage'

const root = () => new Directory(Paths.document, 'lvm-service-packages-v1')
function directory() {
  const dir = root()
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true })
  return dir
}
function file(name: string) {
  if (!/^[a-f0-9]{64}\.[0-9]{12}\.json(?:\.part)?$/.test(name))
    throw new Error('Invalid local package file')
  return new File(directory(), name)
}
const files: PackageFiles = {
  async list() {
    return directory()
      .list()
      .filter((entry) => entry instanceof File)
      .map((entry) => entry.name)
  },
  async read(name) {
    return file(name).text()
  },
  async commit(name, text) {
    const destination = file(name),
      temporary = file(name + '.part')
    if (destination.exists) throw new Error('Package commit collision')
    temporary.create({ overwrite: true })
    temporary.write(text)
    temporary.move(destination)
  },
  async remove(name) {
    const target = file(name)
    if (target.exists) target.delete()
  },
  async size() {
    return directory().size ?? 0
  },
}
// Files avoid Android's per-row AsyncStorage limit for complete chapters/sets.
// This namespace is exclusive to package content, never SecureStore credentials.
export const nativePackageStorage = createPackageFileStorage(files, (key) =>
  Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, key),
)
