import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildPrompt } from './prompt'
import { GenerateRequestSchema } from './schemas'

const existingRequest = {
  storyTitle: 'A story title',
  acceptanceCriteria: 'Acceptance criteria'
}

test('accepts existing generate requests without a summary', () => {
  assert.equal(GenerateRequestSchema.safeParse(existingRequest).success, true)
})

test('accepts an optional summary', () => {
  assert.equal(
    GenerateRequestSchema.safeParse({ ...existingRequest, summary: 'A concise overview' }).success,
    true
  )
})

test('includes a non-empty summary in the prompt', () => {
  const prompt = buildPrompt({ ...existingRequest, summary: '  A concise overview  ' })

  assert.match(prompt, /Summary:\nA concise overview/)
})

test('omits empty and whitespace-only summaries from the prompt', () => {
  for (const summary of ['', '   ']) {
    const prompt = buildPrompt({ ...existingRequest, summary })

    assert.doesNotMatch(prompt, /Summary:/)
    assert.match(prompt, /Story Title: A story title/)
    assert.match(prompt, /Acceptance Criteria:\nAcceptance criteria/)
  }
})
