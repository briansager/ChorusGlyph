import { chromeApi } from './chrome-api'
import { installChorusBridge } from './chorus-bridge'
const api = chromeApi()
if (api) installChorusBridge(api)
