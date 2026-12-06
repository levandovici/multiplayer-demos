import { MultiplayerClient, resolveGameNode } from '/sdk/index.js';
import { accepts, remaining } from './game.js';

const $ = id => document.getElementById(id);
const say = text => $('status').textContent = text;
let client, player, socket, seat, timer, ready = false, moves = '';
function check(response) {
    if (!response.success) throw new Error(response.error || 'Request failed');
    return response;
}
function draw() {
    const left = remaining(moves);
    const mine = moves.length % 2 === seat;
    $('lights').innerHTML = '<i></i>'.repeat(left) + '<i class="off"></i>'.repeat(7 - left);
    $('lights').setAttribute('aria-label', left + ' lights left');
    $('one').disabled = !ready || !mine || !left;
    $('two').disabled = $('one').disabled || left < 2;
    $('link').textContent = socket?.connected ? 'Disconnect' : 'Reconnect';
    say(!left ? (mine ? 'You lost.' : 'You won!') :
        !socket?.connected ? 'Disconnected. Reconnect in this tab.' :
        !ready ? 'Waiting for the other player...' : mine ? 'Your turn.' : 'Their turn.');
}
function send(command) {
    // Only the room host can broadcast. Guests submit all events to the host.
    socket.send(seat === 0 ? 'others' : 'host', command, { moves });
}
async function connect() {
    $('link').disabled = true;
    ready = false;
    try {
        const auth = check(await client.realtime.get(player));
        const channel = client.createRealtime({
            onReceive(command, data) {
                if (channel !== socket || !['hello', 'sync', 'move', 'pause'].includes(command)) return;
                if (command === 'pause') { ready = false; draw(); return; }
                if (command === 'hello') send('sync');
                if (accepts(moves, data?.moves)) {
                    moves = data.moves;
                    ready = true;
                } else if (accepts(data?.moves, moves)) {
                    if (command !== 'hello') send('sync');
                    ready = true;
                }
                draw();
            },
            onClose() {
                if (channel === socket) { ready = false; draw(); }
            }
        });
        socket = channel;
        await channel.connect(auth.token, auth.realtime_server);
        send('hello');
        draw();
    } catch (error) { draw(); say(error.message); }
    finally { $('link').disabled = false; }
}
$('setup').onsubmit = async event => {
    event.preventDefault();
    const submit = event.submitter;
    submit.disabled = true;
    say('Finding your game server...');
    try {
        const key = $('key').value.trim();
        const { region, node } = await resolveGameNode(key);
        client = new MultiplayerClient(key, { baseUrl: node?.api_url });
        if (!player) {
            player = check(await client.players.register($('name').value.trim())).private_key;
            $('key').disabled = $('name').disabled = true;
        }
        const id = $('room').value.trim();
        seat = id ? 1 : 0;
        const room = check(await (id ? client.rooms.join(player, id) :
            client.rooms.create(player, 'Last Light', { maxPlayers: 2, realtime: true })));
        $('details').textContent = region + ' / ' + (seat ? 'Guest' : 'Host') + ' / Room ' + (id || room.room_id);
        $('setup').hidden = true;
        $('play').hidden = false;
        draw();
        timer = setInterval(async () => {
            try { check(await client.rooms.heartbeat(player)); }
            catch (error) { say(error.message); }
        }, 15000);
        await connect();
    } catch (error) { say(error.message); }
    finally { submit.disabled = false; }
};
for (const [id, count] of [['one', '1'], ['two', '2']]) {
    $(id).onclick = () => {
        if (!socket?.connected || !ready || moves.length % 2 !== seat || !accepts(moves, moves + count)) return;
        moves += count;
        draw();
        send('move');
    };
}
$('link').onclick = () => {
    if (!socket?.connected) return connect();
    send('pause');
    socket.close();
    ready = false;
    draw();
};
$('leave').onclick = async () => {
    try {
        check(await client.rooms.leave(player));
        clearInterval(timer);
        socket?.close();
        location.reload();
    } catch (error) { say(error.message); }
};
