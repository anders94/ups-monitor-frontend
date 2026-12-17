const test = require('node:test');
const assert = require('node:assert');
const { lowestReading, chooseBucket, publicDevice } = require('../lib/metrics');
const { estimateOutages, dropRecorded, classify } = require('../lib/outages');

const hour = (h, charge) => ({
  bucketStart: new Date(Date.UTC(2026, 7, 18, h)).toISOString(), minBatteryCapacityPercent: charge,
});

test('recharge hours are not counted as outages', () => {
  const found = estimateOutages([hour(20, '100'), hour(21, '11'), hour(22, '43'), hour(23, '75')]);
  assert.equal(found.length, 1);
  assert.equal(found[0].lowestCharge, 11);
  assert.equal(found[0].end - found[0].start, 3600000);
});

test('an outage spanning hours is one entry; small dips are ignored', () => {
  const found = estimateOutages([hour(1, '98'), hour(2, '80'), hour(3, '40'), hour(4, null), hour(5, '60')]);
  assert.equal(found.length, 1);
  assert.equal(found[0].end - found[0].start, 2 * 3600000);
});

test('estimates give way to recorded events, including open ones', () => {
  const e = [{ start: 100, end: 200 }];
  assert.equal(dropRecorded(e, [{ start: 150, end: 160 }]).length, 0);
  assert.equal(dropRecorded(e, [{ start: 150, end: null }]).length, 0);
  assert.equal(dropRecorded(e, [{ start: 250, end: 260 }]).length, 1);
});

test('brief events are split by input voltage', () => {
  const brief = { start: 0, end: 60000, seconds: 60 };
  assert.equal(classify(brief, [{ onBattery: true, inputVoltage: '122' }]), 'self-test');
  assert.equal(classify(brief, [{ onBattery: true, inputVoltage: '0' }]), 'outage');
  assert.equal(classify(brief, []), 'brief');
  assert.equal(classify({ ...brief, seconds: 900 }, []), 'outage');
  assert.equal(classify({ start: 0, end: null, seconds: 60 }, []), 'outage');
});

test('data older than raw retention uses stored buckets', () => {
  const now = new Date('2026-12-17T00:00:00Z');
  const ago = (d) => new Date(now - d * 86400000);
  assert.deepEqual(chooseBucket(ago(1), now, now), { bucket: 900, stored: false });
  assert.deepEqual(chooseBucket(ago(90), now, now), { bucket: 21600, stored: true });
  assert.deepEqual(chooseBucket(ago(60), ago(59), now), { bucket: 3600, stored: true });
});

test('the load cutoff is the smallest non-zero reading', () => {
  const rows = ['0.00', '47.00', null, '43.00'].map((maxOutputPowerWatts) => ({ maxOutputPowerWatts }));
  assert.equal(lowestReading(rows), 43);
  assert.equal(lowestReading([{ maxOutputPowerWatts: '0.00' }]), null);
});

test('SNMP credentials never leave the server', () => {
  const d = publicDevice({ id: 1, name: 'x', host: 'h', snmpAuthKey: 'a', snmpPrivKey: 'b' });
  assert.deepEqual(Object.keys(d).filter((k) => /snmp|host/i.test(k)), []);
});
