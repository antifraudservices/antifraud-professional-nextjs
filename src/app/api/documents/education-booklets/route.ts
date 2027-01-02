import {createConfiguredEducationBookletHandler} from 'antifraud-sdk-node-ts'

export const runtime = 'nodejs'

function educationBooklet(request: Request): Promise<Response> {
  const handle = createConfiguredEducationBookletHandler({
    ...process.env,
    ANTIFRAUD_DOCUMENT_REGISTERED_EDUCATION_BOOKLETS: 'true',
  })
  return handle(request)
}

export const GET = educationBooklet
export const POST = educationBooklet
