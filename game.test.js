import test from 'node:test';
import assert from 'node:assert/strict';
import { accepts, remaining } from './browser/game.js';

test('seven lights, alternating moves and exact finish', () => {
    let moves = '';
    for (const count of '2212') {
        assert.ok(accepts(moves, moves + count));
        moves += count;
    }
    assert.equal(remaining(moves), 0);
    assert.equal(accepts(moves, moves + '1'), false);
});
test('reconnect accepts an extended history and ignores stale or conflicting turns', () => {
    assert.ok(accepts('21', '212'));
    assert.ok(accepts('212', '212'));
    for (const bad of ['2', '111', '213', '21222', null, {}]) {
        assert.equal(accepts('21', bad), false);
    }
});
