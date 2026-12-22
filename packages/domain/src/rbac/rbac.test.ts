import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canAssignRole, hasPermission } from './index'

test('a business admin can only give out business roles (never a platform role)', () => {
  assert.equal(canAssignRole('CUSTOMER_ADMIN', 'CUSTOMER_STAFF'), true)
  assert.equal(canAssignRole('CUSTOMER_ADMIN', 'CUSTOMER_ADMIN'), true)
  assert.equal(canAssignRole('CUSTOMER_ADMIN', 'PLATFORM_ADMIN'), false)
  assert.equal(canAssignRole('CUSTOMER_ADMIN', 'PLATFORM_OPERATOR'), false)
})

test('staff give out no roles; operators everything but platform admin', () => {
  assert.equal(canAssignRole('CUSTOMER_STAFF', 'CUSTOMER_STAFF'), false)
  assert.equal(canAssignRole('PLATFORM_OPERATOR', 'PLATFORM_ADMIN'), false)
  assert.equal(canAssignRole('PLATFORM_OPERATOR', 'CUSTOMER_ADMIN'), true)
  assert.equal(canAssignRole('PLATFORM_ADMIN', 'PLATFORM_ADMIN'), true)
})

test('a business admin can remove staff; reception cannot', () => {
  assert.equal(hasPermission('CUSTOMER_ADMIN', 'user:delete'), true)
  assert.equal(hasPermission('CUSTOMER_STAFF', 'user:delete'), false)
})
