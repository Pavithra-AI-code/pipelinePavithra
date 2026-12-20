import assert from 'node:assert/strict'
import { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import express from 'express'
import { Server } from 'node:http'
import { generateRouter } from './generate'

const prompts: string[] = []
let apiServer: Server
let mockGroqServer: Server
let apiUrl: string
const originalGroqEnv = {
  apiKey: process.env.groq_API_KEY,
  apiBase: process.env.groq_API_BASE,
  model: process.env.groq_MODEL
}

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        reject(new Error('Test server did not bind to a TCP port'))
        return
      }
      resolve((address as AddressInfo).port)
    })
  })
}

function close(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve())
  })
}

before(async () => {
  const mockGroqApp = express()
  mockGroqApp.use(express.json())
  mockGroqApp.post('/chat/completions', (req, res) => {
    const userMessage = req.body.messages.find((message: { role: string }) => message.role === 'user')
    prompts.push(userMessage.content)
    res.json({
      model: 'test-model',
      choices: [{
        message: {
          content: JSON.stringify({ cases: [], promptTokens: 0, completionTokens: 0 })
        }
      }],
      usage: { prompt_tokens: 10, completion_tokens: 5 }
    })
  })
  mockGroqServer = mockGroqApp.listen(0, '127.0.0.1')
  const mockPort = await new Promise<number>((resolve, reject) => {
    mockGroqServer.once('error', reject)
    mockGroqServer.once('listening', () => {
      const address = mockGroqServer.address()
      if (!address || typeof address === 'string') {
        reject(new Error('Mock Groq server did not bind to a TCP port'))
        return
      }
      resolve(address.port)
    })
  })

  process.env.groq_API_KEY = 'test-key'
  process.env.groq_API_BASE = `http://127.0.0.1:${mockPort}`
  process.env.groq_MODEL = 'test-model'

  const app = express()
  app.use(express.json())
  app.use('/api/generate-tests', generateRouter)
  apiServer = app.listen(0, '127.0.0.1')
  const apiPort = await new Promise<number>((resolve, reject) => {
    apiServer.once('error', reject)
    apiServer.once('listening', () => {
      const address = apiServer.address()
      if (!address || typeof address === 'string') {
        reject(new Error('API test server did not bind to a TCP port'))
        return
      }
      resolve(address.port)
    })
  })
  apiUrl = `http://127.0.0.1:${apiPort}`
})

after(async () => {
  await Promise.all([close(apiServer), close(mockGroqServer)])
  if (originalGroqEnv.apiKey === undefined) delete process.env.groq_API_KEY
  else process.env.groq_API_KEY = originalGroqEnv.apiKey
  if (originalGroqEnv.apiBase === undefined) delete process.env.groq_API_BASE
  else process.env.groq_API_BASE = originalGroqEnv.apiBase
  if (originalGroqEnv.model === undefined) delete process.env.groq_MODEL
  else process.env.groq_MODEL = originalGroqEnv.model
})

test('POST /api/generate-tests forwards a summary into the LLM prompt', async () => {
  const response = await fetch(`${apiUrl}/api/generate-tests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      storyTitle: 'A story title',
      acceptanceCriteria: 'Acceptance criteria',
      summary: 'A concise overview'
    })
  })

  assert.equal(response.status, 200)
  const body = await response.json() as { cases: unknown[] }
  assert.deepEqual(body.cases, [])
  assert.match(prompts[prompts.length - 1], /Summary:\nA concise overview/)
})

test('POST /api/generate-tests still accepts requests without a summary', async () => {
  const response = await fetch(`${apiUrl}/api/generate-tests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      storyTitle: 'A story title',
      acceptanceCriteria: 'Acceptance criteria'
    })
  })

  assert.equal(response.status, 200)
  const body = await response.json() as { cases: unknown[] }
  assert.deepEqual(body.cases, [])
  assert.doesNotMatch(prompts[prompts.length - 1], /Summary:/)
})
