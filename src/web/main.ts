import { fileURLToPath } from 'node:url'
import { site } from './server.js'

// Sprites only sends visitors to a service that listens on every address.
site(process.env.NANA_DIR ?? 'data', fileURLToPath(new URL('../../public', import.meta.url))).listen(8080, '0.0.0.0', () => console.log('listening on 8080'))
