export function remaining(moves) {
    return 7 - [...moves].reduce((sum, digit) => sum + Number(digit), 0);
}

// A reconnect may recover several turns. Reject forks, stale snapshots and moves after a win.
export function accepts(current, next) {
    return typeof next === 'string' && /^[12]{0,7}$/.test(next)
        && next.startsWith(current) && remaining(next) >= 0;
}
