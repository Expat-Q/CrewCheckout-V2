import { readFileSync } from 'node:fs'
import { analyse } from '../service/pilot-study.mjs'
if (!process.argv[2])
  throw Error('Supply a local JSON file of matched observations.')
console.log(
  JSON.stringify(
    analyse(JSON.parse(readFileSync(process.argv[2], 'utf8'))),
    null,
    2,
  ),
)
