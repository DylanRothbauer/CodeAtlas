import { preview } from 'vite'
export default async function start() {
  const server = await preview({
    preview: { host: '127.0.0.1', port: 5184, strictPort: true },
  })
  return () => server.close()
}
