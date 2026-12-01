const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../lib/socialWorkflow.ts'), 'utf8');
const context = { exports: {} };
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
const ui = context.exports;
const server = require('../../Backendjs/src/controllers/social.controller');
const machine = require('../../Backendjs/src/utils/socialPostMachine');

test('independently deployed UI and API agree on workflow events, edges and next actions', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(ui.POST_TRANSITIONS)), machine.TRANSITIONS);
  for (const from of machine.STATES) {
    assert.equal(ui.nextStage(from), machine.nextStage(from));
    for (const to of machine.STATES) assert.equal(ui.canMove(from, to), machine.canMove(from, to), `${from} -> ${to}`);
  }
});

for (const [format, maker, staleStep] of [
  ['Static post', 'graphic', 'video'], ['Carousel', 'graphic', 'video'],
  ['Reel', 'video', 'graphic'], ['Influencer Reel', 'video', 'graphic'], ['Video', 'video', 'graphic'],
]) {
  test(`${format} shows only its maker and social reviewer, including legacy steps`, () => {
    assert.deepEqual(Array.from(ui.chainFor(format)), [maker, 'social']);
    for (const stage of ['planned', 'client', 'production']) {
      assert.equal(ui.roleFor(stage, format, staleStep), maker);
      assert.equal(server.stageRole(stage, format, staleStep), maker);
    }
    for (const stage of ['approval', 'ready', 'posted']) {
      assert.equal(ui.roleFor(stage, format, staleStep), 'social');
      assert.equal(server.stageRole(stage, format, staleStep), 'social');
    }
  });
}

test('changing a planned static post to a reel selects its video editor', async () => {
  const req = { body: { format: 'Reel' }, _post: Promise.resolve({ status: 'planned', format: 'Post', step: null, assigneeId: 11, team: { graphic: 11, video: 22, social: 33 } }) };
  await server.assignOnStageChange(req, {}, (error) => { if (error) throw error; });
  assert.equal(req.body.assigneeId, 22);
  assert.equal(req.body.step, null);
});

test('entering production corrects a legacy graphic step on a reel', async () => {
  const req = { body: { status: 'production', step: 'graphic' }, _post: Promise.resolve({ status: 'planned', format: 'Reel', step: null, assigneeId: 22, team: { graphic: 11, video: 22 } }) };
  await server.assignOnStageChange(req, {}, (error) => { if (error) throw error; });
  assert.equal(req.body.step, 'video');
  assert.equal(req.body.assigneeId, 22);
});

test('overdue uses the exact India go-live time, not local midnight', () => {
  const post = { status: 'ready', postDate: '2026-11-10', postTime: '10:00' };
  assert.equal(ui.overdueAt(post, new Date('2026-11-10T04:29:59Z')), false);
  assert.equal(ui.overdueAt(post, new Date('2026-11-10T04:30:01Z')), true);
  assert.equal(ui.indiaToday(new Date('2026-11-09T19:00:00Z')), '2026-11-10');
});
test('carousel reordering preserves each artwork and its positioned tags', () => {
  const first = { url: 'a.jpg', userTags: [{ username: 'creator', x: 0.2, y: 0.4 }] };
  const second = { url: 'b.jpg' };
  const reordered = ui.moveArtwork([first, second], 1, 0);
  assert.equal(reordered[0], second); assert.equal(reordered[1], first);
  assert.equal(first.userTags[0].x, 0.2);
});

test('approval just before midnight schedules both date and time for the next day in India', () => {
  const next = ui.scheduleAfterApproval(new Date('2026-11-30T18:29:00Z'));
  assert.equal(next.postDate, '2026-12-01');
  assert.equal(next.postTime, '00:01');
  const sameDay = ui.scheduleAfterApproval(new Date('2026-11-30T04:30:00Z'));
  assert.equal(sameDay.postDate, '2026-11-30');
  assert.equal(sameDay.postTime, '10:02');
});
