export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.ANTIFRAUD_DOCUMENT_SESSION_MODULE === 'packaged') {
    const {resolve} = await import('node:path')
    process.env.ANTIFRAUD_DOCUMENT_SESSION_MODULE = resolve(process.cwd(), 'private-document-authority.cjs')
  }
}
