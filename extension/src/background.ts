import { chromeApi } from './chrome-api'
import { installBackground } from './background-core'
const api = chromeApi()
if (api) installBackground(api)
