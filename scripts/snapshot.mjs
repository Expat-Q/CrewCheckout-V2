import { snapshot } from '../service/snapshot.mjs'
import { resolve, relative, isAbsolute } from 'node:path'
import { realpathSync } from 'node:fs'
import { basename, dirname } from 'node:path'
const dest = process.argv[2]
if (!dest)
  throw Error('Provide an unused private destination outside this project.')
const path = resolve(realpathSync(dirname(dest)), basename(dest))
const fromProject = relative(realpathSync('.'), path)
if (!isAbsolute(fromProject) && !/^\.\.[\\/]/.test(fromProject))
  throw Error('Use a location outside the project.')
await snapshot(resolve('local/crew.sqlite'), path)
console.log('Snapshot checked. Keep both files together in protected storage.')
