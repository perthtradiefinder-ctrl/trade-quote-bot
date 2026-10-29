import test from 'node:test';
import assert from 'node:assert/strict';
import { requestPasswordRecovery, setRecoveredPassword } from '../lib/password-recovery.ts';

test('recovery email trims address and returns only to this app origin', async () => {
  let called = false;
  await requestPasswordRecovery({ resetPasswordForEmail: async (email, options) => {
    called = true; assert.equal(email, 'qa@example.invalid');
    assert.equal(options.redirectTo, 'https://staging.example/reset-password'); return { error: null };
  } }, ' qa@example.invalid ', 'https://staging.example');
  assert.ok(called);
});
test('missing session never reaches password update', async () => {
  await assert.rejects(setRecoveredPassword({getSession: async () => ({data:{session:null},error:null}),updateUser: async () => {throw new Error('must not run');}}, 'long-password-123', 'long-password-123'), /expired/);
});
test('mismatch never reaches authentication service', async () => {
  const noCall = async (): Promise<never> => {throw new Error('must not run');};
  await assert.rejects(setRecoveredPassword({getSession:noCall,updateUser:noCall}, 'long-password-123', 'different-password'), /do not match/);
});
test('authenticated recovery updates password once', async () => {
  let count=0;
  await setRecoveredPassword({getSession:async()=>({data:{session:{}},error:null}),updateUser:async attributes=>{count++;assert.equal(attributes.password,'long-password-123');return {error:null};}},'long-password-123','long-password-123');
  assert.equal(count,1);
});
test('provider failures do not disclose email or provider details', async () => {
  await assert.rejects(requestPasswordRecovery({resetPasswordForEmail: async()=>({error:{message:'private provider details'}})},'qa@example.invalid','https://staging.example'), /Reset email could not be requested/);
});
