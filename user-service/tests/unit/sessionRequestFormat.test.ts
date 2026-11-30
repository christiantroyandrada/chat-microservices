import express, { Request, Response } from 'express'
import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import router from '../../src/routes/userServiceRouter'

jest.mock('../../src/controllers/PrekeyController', () => ({
  __esModule: true,
  default: {
    publishPrekey: jest.fn(), getPrekeyBundle: jest.fn(),
    storeSignalKeys: jest.fn(), getSignalKeys: jest.fn(),
  },
}))

jest.mock('../../src/controllers/AuthController', () => {
  const issueSession = (_req: Request, res: Response) =>
    res.cookie('jwt', 'fixture-session').json({ status: 200 })
  return {
    __esModule: true,
    default: {
      login: issueSession, registration: issueSession, logout: jest.fn(),
      getCurrentUser: jest.fn(), search: jest.fn(), getUserById: jest.fn(),
    },
  }
})

let server: Server
let origin: string

beforeAll(async () => {
  const app = express()
  app.use(express.json(), express.urlencoded({ extended: true }), router)
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close(error => error ? reject(error) : resolve()))
})

test.each(['/login', '/register'])('%s only issues cookies for JSON requests', async (path) => {
  const fields = { username: 'test-user', email: 'user@example.test', password: 'ExamplePassword123!' }
  const form = await fetch(origin + path, { method: 'POST', body: new URLSearchParams(fields) })
  expect(form.status).toBe(400)
  expect(form.headers.get('set-cookie')).toBeNull()
  expect(await form.json()).toMatchObject({ errors: [{ field: 'content-type' }] })

  const json = await fetch(origin + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(fields),
  })
  expect(json.status).toBe(200)
  expect(json.headers.get('set-cookie')).toContain('jwt=')
  expect(await json.json()).toEqual({ status: 200 })
})
