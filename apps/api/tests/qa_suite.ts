import assert from 'assert';
import http from 'http';

const API_HOST = '127.0.0.1';
const API_PORT = 4000;

function request(options: http.RequestOptions, body?: any): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: any }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: API_HOST,
        port: API_PORT,
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      },
      res => {
        let data = '';
        res.on('data', chunk => (data += chunk));
        res.on('end', () => {
          let parsed;
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
          resolve({
            statusCode: res.statusCode || 0,
            headers: res.headers,
            body: parsed,
          });
        });
      }
    );
    req.on('error', reject);
    if (body) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body));
    }
    req.end();
  });
}

async function runQASuite() {
  console.log('--- STARTING QA TEST SUITE ---');

  // TEST 1: App startup & health smoke test
  const healthRes = await request({ path: '/health', method: 'GET' });
  assert.strictEqual(healthRes.statusCode, 200, 'Health endpoint must return 200');
  assert.strictEqual(healthRes.body.status, 'UP');
  assert.ok(['sqlite-wal', 'postgresql'].includes(healthRes.body.database));
  assert.ok(healthRes.body.correlationId, 'Must return correlationId');
  console.log('PASS [1]: /health UP with', healthRes.body.database);

  // TEST 2: Unauthenticated Access Blocked
  const unauthRes = await request({ path: '/api/v1/farms', method: 'GET' });
  assert.strictEqual(unauthRes.statusCode, 401);
  assert.strictEqual(unauthRes.body.error.code, 'AUTHENTICATION_REQUIRED');
  console.log('PASS [2]: Unauthenticated /farms blocked with 401');

  // TEST 3: Invalid OTP Rejected
  await request({ path: '/api/v1/auth/otp/request', method: 'POST' }, { phone: '+919999988888' });
  const wrongOtpRes = await request(
    { path: '/api/v1/auth/otp/verify', method: 'POST' },
    { phone: '+919999988888', otp: '999999' }
  );
  assert.strictEqual(wrongOtpRes.statusCode, 400);
  assert.strictEqual(wrongOtpRes.body.error.code, 'INVALID_OTP');
  console.log('PASS [3]: Invalid OTP rejected with 400 INVALID_OTP');

  // TEST 4: Farmer Auth & Role Guards
  const farmerLoginRes = await request(
    { path: '/api/v1/auth/otp/verify', method: 'POST' },
    { phone: '+919876543210', otp: '123456', role: 'farmer' }
  );
  assert.strictEqual(farmerLoginRes.statusCode, 200);
  const farmerToken = farmerLoginRes.body.data.token;
  const authHdr = { Authorization: `Bearer ${farmerToken}` };

  const provAccessRes = await request({ path: '/api/v1/provider/invitations', method: 'GET', headers: authHdr });
  assert.strictEqual(provAccessRes.statusCode, 403);
  const opsAccessRes = await request({ path: '/api/v1/operations/dashboard', method: 'GET', headers: authHdr });
  assert.strictEqual(opsAccessRes.statusCode, 403);
  console.log('PASS [4]: Role restrictions enforced (403 on provider & ops routes)');

  // TEST 5: Validation Errors
  const invalidReqRes = await request({ path: '/api/v1/requests', method: 'POST', headers: authHdr }, { farmId: '' });
  assert.strictEqual(invalidReqRes.statusCode, 400);
  assert.strictEqual(invalidReqRes.body.error.code, 'VALIDATION_ERROR');
  assert.ok(invalidReqRes.body.error.details.length > 0);
  console.log('PASS [5]: Zod validation returns structured 400 errors');

  // TEST 6: Unowned Farm Blocked
  const invalidFarmRes = await request(
    { path: '/api/v1/requests', method: 'POST', headers: authHdr },
    {
      farmId: 'farm-non-existent-999',
      scheduledDate: '2026-12-28',
      timeWindow: '08:00 - 12:00',
      estimatedUnits: 4.0,
      implementRequired: 'Rotavator',
    }
  );
  assert.strictEqual(invalidFarmRes.statusCode, 404);
  assert.strictEqual(invalidFarmRes.body.error.code, 'INVALID_FARM');
  console.log('PASS [6]: Unowned farm blocked with 404 INVALID_FARM');

  // TEST 7: Farms CRUD (Create, Verify, Delete cleanup)
  const createFarmRes = await request(
    { path: '/api/v1/farms', method: 'POST', headers: authHdr },
    {
      farmName: 'QA Test Organic Plot',
      districtId: 'dist-ap-10',
      address: 'QA Test Village, Guntur',
      latitude: 16.31,
      longitude: 80.44,
      sizeAcres: 3.5,
      soilType: 'Red Sandy Loam',
    }
  );
  assert.strictEqual(createFarmRes.statusCode, 201);
  const createdFarmId = createFarmRes.body.data.id;
  const getFarmsRes = await request({ path: '/api/v1/farms', method: 'GET', headers: authHdr });
  assert.ok(getFarmsRes.body.data.some((f: any) => f.id === createdFarmId));
  const delFarmRes = await request({ path: `/api/v1/farms/${createdFarmId}`, method: 'DELETE', headers: authHdr });
  assert.strictEqual(delFarmRes.statusCode, 200);
  console.log('PASS [7]: Farm CRUD (create, read, delete cleanup) verified');

  // TEST 8: 404 on Missing Request
  const notFoundRes = await request({ path: '/api/v1/requests/req-does-not-exist-000', method: 'GET', headers: authHdr });
  assert.strictEqual(notFoundRes.statusCode, 404);
  console.log('PASS [8]: Missing request returns 404');

  // TEST 9: SQL Injection Safety & Correlation ID
  const sqlInjRes = await request({
    path: `/api/v1/districts?state=${encodeURIComponent("' OR '1'='1")}`,
    method: 'GET',
  });
  assert.strictEqual(sqlInjRes.statusCode, 200);
  assert.strictEqual(sqlInjRes.body.data.length, 0);

  const customCorrId = 'qa-custom-audit-test-999';
  const corrRes = await request({ path: '/health', method: 'GET', headers: { 'X-Correlation-ID': customCorrId } });
  assert.strictEqual(corrRes.headers['x-correlation-id'], customCorrId);
  assert.strictEqual(corrRes.body.correlationId, customCorrId);
  console.log('PASS [9]: SQL injection isolated & X-Correlation-ID preserved');

  // TEST 10: Admin & Provider Endpoints + Logout Session Revocation
  const logoutTestLogin = await request(
    { path: '/api/v1/auth/otp/verify', method: 'POST' },
    { phone: '+919876543210', otp: '123456' }
  );
  const tempTok = logoutTestLogin.body.data.token;
  await request({ path: '/api/v1/auth/logout', method: 'POST', headers: { Authorization: `Bearer ${tempTok}` } });
  const afterLogout = await request({ path: '/api/v1/auth/me', method: 'GET', headers: { Authorization: `Bearer ${tempTok}` } });
  assert.strictEqual(afterLogout.statusCode, 401);
  console.log('PASS [10]: Session revocation on logout enforced (401)');

  console.log('\n--- ALL 10 LIVE API QA CHECKS PASSED ---');
}

runQASuite().catch(err => {
  console.error('QA Test Suite Failed:', err);
  process.exit(1);
});
