export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export const SSE_BASE_URL = import.meta.env.VITE_SSE_URL
    ? import.meta.env.VITE_SSE_URL.replace(/\/events\/?$/, '')
    : 'http://localhost:3001';

export const SSE_URL = `${SSE_BASE_URL}/events`;

export const BROADCAST_URL = import.meta.env.VITE_BROADCAST_URL || SSE_BASE_URL;

let sseConnection = null;

export const fetchJSON = async (url, options = {}) => {
    const response = await fetch(url, {
        ...options,
        headers: options.headers
    });
    if (response.status === 204) return null;
    const text = await response.text();
    if (!response.ok) {
        throw new Error(`Request failed (${response.status}): ${text || response.statusText}`);
    }
    return text ? JSON.parse(text) : null;
};

export const local = {
    get: (key) => localStorage.getItem(key),
    set: (key, val) => localStorage.setItem(key, val),
    clearGame: () => ['currentRound', 'currentRoundId', 'totalRounds', 'currentPartyId', 'myUserId'].forEach(k => localStorage.removeItem(k)),
    clearAll: () => ['roomCode', 'roomId', 'token', 'currentRound', 'currentRoundId', 'totalRounds', 'currentPartyId', 'myUserId'].forEach(k => localStorage.removeItem(k))
};

export function getSSEConnection() {
    if (!sseConnection || sseConnection.readyState === EventSource.CLOSED) {
        sseConnection = new EventSource(SSE_URL);
        sseConnection.onopen = () => console.log('SSE connected');
        sseConnection.onerror = () => console.warn('SSE error');
    }
    return sseConnection;
}

export async function ensureMyUserId() {
    let myId = parseInt(local.get('myUserId'), 10);
    if (!myId || Number.isNaN(myId)) {
        const token = local.get('token');
        if (token) {
            const users = await fetchJSON(`${API_URL}/users?token=eq.${token}`);
            if (users && users[0]) {
                myId = users[0].id;
                local.set('myUserId', myId);
            }
        }
    }
    return myId;
}

export async function leaveRoom(event) {
    event?.preventDefault();
    const roomId = local.get('roomId');
    try {
        const users = await fetchJSON(`${API_URL}/users?room_id=eq.${roomId}`);
        const me = users.find(u => u.token === local.get('token'));

        if (me) {
            if (users.length === 1) {
                await fetchJSON(`${API_URL}/users?id=eq.${me.id}`, { method: 'DELETE' });
                await fetchJSON(`${API_URL}/parties?room_id=eq.${roomId}`, { method: 'DELETE' });
                await fetchJSON(`${API_URL}/rooms?id=eq.${roomId}`, { method: 'DELETE' });
            } else {
                if (me.is_host) {
                    const nextHost = users.find(u => u.id !== me.id);
                    if (nextHost) {
                        await fetchJSON(`${API_URL}/users?id=eq.${nextHost.id}`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ is_host: true })
                        });
                    }
                }
                await fetchJSON(`${API_URL}/users?id=eq.${me.id}`, { method: 'DELETE' });
            }
        }
    } catch (error) {
        console.error('Unable to leave the room:', error);
        alert('Could not leave the room. Please try again.');
        return;
    }
    local.clearAll();
    window.location.replace('/createorjoinroom/');
}

const path = window.location.pathname.toLowerCase();
const createToken = () => crypto.randomUUID();
const createRoomCode = () => {
    const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const randomBytes = crypto.getRandomValues(new Uint8Array(8));
    return Array.from(randomBytes, value => characters[value % characters.length]).join('');
};

async function startGame() {
    local.clearGame();
    const roomCode = local.get('roomCode');
    await fetchJSON(`${BROADCAST_URL}/broadcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'start', data: { roomId: local.get('roomId'), roomCode } })
    });
}

if (path === '/' || path === '/index.html') {
    document.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        const username = document.querySelector('#username').value.trim();
        if (!username) {
            alert('Enter a username to continue.');
            return;
        }
        local.set('username', username);
        window.location.replace('/createorjoinroom/');
    });
}

if (path.includes('/createorjoinroom')) {
    if (!local.get('username')) {
        window.location.replace('/');
    }
    document.querySelector('#welcome').textContent = `Welcome, ${local.get('username')}! Choose a room to continue.`;
    document.querySelector('#create-room-btn').addEventListener('click', () => window.location.replace('/configureroom/'));
    document.querySelector('#show-join-btn').addEventListener('click', () => document.querySelector('#join-section').classList.toggle('hidden'));

    document.querySelector('#join-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const roomCode = document.querySelector('#room-code').value.trim().toUpperCase();
        const username = local.get('username');
        const errorMessage = document.querySelector('#join-error');
        const submitButton = e.currentTarget.querySelector('button[type="submit"]');
        errorMessage.textContent = '';
        if (!username) {
            window.location.replace('/');
            return;
        }
        submitButton.disabled = true;

        try {
            const rooms = await fetchJSON(`${API_URL}/rooms?code=eq.${roomCode}`);

            if (rooms.length === 0) throw new Error('No room exists with that code.');
            const roomId = rooms[0].id;

            const users = await fetchJSON(`${API_URL}/users?room_id=eq.${roomId}`);
            const party = await fetchJSON(`${API_URL}/parties?room_id=eq.${roomId}`);

            if (party.length > 0 && users.length >= party[0].max_players) throw new Error('This room is full.');
            if (users.some(u => u.username.toLowerCase() === username.toLowerCase())) throw new Error('That username is already taken.');

            const token = createToken();
            await fetchJSON(`${API_URL}/users`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, token, is_host: false, room_id: roomId })
            });

            local.clearGame();
            local.set('roomCode', roomCode);
            local.set('roomId', roomId);
            local.set('token', token);
            window.location.replace(`/room/?code=${roomCode}`);
        } catch (error) {
            console.error('Unable to join the room:', error);
            errorMessage.textContent = error.message || 'Unable to join the room. Check the services and try again.';
            submitButton.disabled = false;
        }
    });
}

if (path.includes('/configureroom')) {
    document.querySelector('#config-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = local.get('username');
        const errorMessage = document.querySelector('#config-error');
        const submitButton = e.currentTarget.querySelector('button[type="submit"]');
        errorMessage.textContent = '';
        if (!username) {
            window.location.replace('/');
            return;
        }
        submitButton.disabled = true;
        submitButton.textContent = 'Creating room...';
        let roomId;

        try {
            const roomCode = createRoomCode();
            const rooms = await fetchJSON(`${API_URL}/rooms`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
                body: JSON.stringify({ code: roomCode })
            });
            roomId = rooms?.[0]?.id;
            if (!roomId) throw new Error('The room was created without returning its ID.');

            await fetchJSON(`${API_URL}/parties`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    num_rounds: parseInt(document.querySelector('#num-rounds').value, 10),
                    max_players: parseInt(document.querySelector('#max-players').value, 10),
                    round_time: parseInt(document.querySelector('#round-time').value, 10),
                    room_id: roomId,
                    modality_id: parseInt(document.querySelector('#modality').value, 10)
                })
            });

            const token = createToken();
            await fetchJSON(`${API_URL}/users`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, token, is_host: true, room_id: roomId })
            });

            local.clearGame();
            local.set('roomCode', roomCode);
            local.set('roomId', roomId);
            local.set('token', token);
            window.location.replace(`/room/?code=${roomCode}`);
        } catch (error) {
            console.error('Unable to create the room:', error);
            if (roomId) {
                try {
                    await fetchJSON(`${API_URL}/rooms?id=eq.${roomId}`, { method: 'DELETE' });
                } catch (cleanupError) {
                    console.error('Unable to clean up the incomplete room:', cleanupError);
                }
            }
            errorMessage.textContent = 'Unable to create the room. Check that the database and API are running, then try again.';
            submitButton.disabled = false;
            submitButton.textContent = 'Create room';
        }
    });
}

if (path.includes('/room')) {
    const roomCode = local.get('roomCode');
    if (!roomCode) window.location.replace('/createorjoinroom/');
    document.querySelector('#coderoom').textContent = roomCode;
    document.querySelector('#copycoderoom').addEventListener('click', async () => {
        await navigator.clipboard.writeText(roomCode);
    });

    const leaveBtn = document.querySelector('#leave-room-btn');
    if (leaveBtn) leaveBtn.addEventListener('click', leaveRoom);

    async function updatePlayerCount() {
        const rooms = await fetchJSON(`${API_URL}/rooms?code=eq.${roomCode}`);
        if (rooms.length === 0) {
            alert('This room has been deleted.');
            local.clearAll();
            window.location.replace('/createorjoinroom/');
            return;
        }

        const roomId = rooms[0].id;
        const users = await fetchJSON(`${API_URL}/users?room_id=eq.${roomId}`);
        const party = await fetchJSON(`${API_URL}/parties?room_id=eq.${roomId}`);

        if (party.length > 0) document.querySelector('#number-of-players').textContent = `${users.length}/${party[0].max_players}`;

        const me = users.find(u => u.token === local.get('token'));
        const playBtn = document.querySelector('#play-game-btn');
        if (playBtn) {
            playBtn.classList.toggle('hidden', !(me && me.is_host));
            playBtn.style.display = me && me.is_host ? '' : 'none';
        }

        const playerList = document.getElementById('player-list');
        playerList.replaceChildren(...users.map(user => {
            const player = document.createElement('div');
            player.className = 'flex items-center justify-between bg-white/20 px-4 py-3 rounded-xl text-white font-medium shadow-sm border border-white/10';

            const name = document.createElement('span');
            name.textContent = user.username;
            player.append(name);

            if (user.is_host) {
                const crown = document.createElement('i');
                crown.className = 'fa-solid fa-crown text-yellow-400 text-lg';
                crown.setAttribute('aria-label', 'Host');
                player.append(crown);
            }
            return player;
        }));
    }

    updatePlayerCount();

    const eventSource = getSSEConnection();
    eventSource.addEventListener('users', updatePlayerCount);
    eventSource.addEventListener('rooms', (e) => { if (JSON.parse(e.data).action === 'DELETE') updatePlayerCount(); });
    eventSource.addEventListener('start', (e) => {
        const payload = JSON.parse(e.data);
        const tRoomId = payload.roomId || payload.data?.room_id;
        if (String(tRoomId) === String(local.get('roomId'))) window.location.replace(`/round/?code=${roomCode}`);
    });

    const playBtnGlobal = document.querySelector('#play-game-btn');
    if (playBtnGlobal) {
        playBtnGlobal.addEventListener('click', startGame);
    }
}

if (path.includes('/round')) {
    let currentRound = parseInt(local.get('currentRound'), 10) || 1;
    let totalRounds, roundTime, currentPartyId, currentRoundId, myUserId, myAnswer = null;
    let roundInterval = null;
    let totalUsers = 0;

    async function start() {
        myUserId = await ensureMyUserId();
        const roomId = local.get('roomId');
        const party = await fetchJSON(`${API_URL}/parties?room_id=eq.${roomId}&order=id.desc&limit=1`);
        const users = await fetchJSON(`${API_URL}/users?room_id=eq.${roomId}`);
        if (!party.length || !myUserId) {
            window.location.replace('/createorjoinroom/');
            return;
        }

        totalRounds = party[0].num_rounds;
        roundTime = party[0].round_time;
        currentPartyId = party[0].id;
        totalUsers = users.length;

        local.set('currentRound', currentRound);
        local.set('totalRounds', totalRounds);
        local.set('currentPartyId', currentPartyId);

        initCountdown();
    }

    function initCountdown() {
        let seconds = 3;
        const countdown = document.getElementById('countdown-screen');
        const game = document.getElementById('game-content');
        const countdownSeconds = document.getElementById('countdown-seconds');

        const tick = () => {
            countdownSeconds.textContent = seconds;
            if (seconds === 0) {
                countdown.classList.add('hidden');
                game.classList.remove('hidden');
                loadRound();
            } else { seconds--; setTimeout(tick, 1000); }
        };
        tick();
    }

    async function loadRound() {
        const rounds = await fetchJSON(`${API_URL}/rounds?party_id=eq.${currentPartyId}&order=id.asc`);
        if (rounds.length >= currentRound) {
            const round = rounds[currentRound - 1];
            currentRoundId = round.id;
            local.set('currentRoundId', currentRoundId);
            showRoundContent(round);
        } else {
            const res = await fetchJSON(`${API_URL}/rpc/ensure_round`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ p_party_id: currentPartyId, p_round_number: currentRound })
            });
            const round = await fetchJSON(`${API_URL}/rounds?id=eq.${res}`);
            currentRoundId = res;
            local.set('currentRoundId', currentRoundId);
            showRoundContent(round[0]);
        }
    }

    async function checkIfAllAnswered() {
        const answers = await fetchJSON(`${API_URL}/answers?round_id=eq.${currentRoundId}`);
        const answeredUserIds = new Set(answers.map(answer => answer.user_id));
        if (totalUsers > 0 && answeredUserIds.size >= totalUsers) {
            clearInterval(roundInterval);
            window.location.replace('/answersvotes/');
        }
    }

    function showRoundContent(round) {
        const content = round.content;
        const container = document.getElementById('round-content');
        const imageUrl = URL.canParse(content) ? new URL(content) : null;
        if (imageUrl && ['https:', 'http:'].includes(imageUrl.protocol)) {
            const image = document.createElement('img');
            image.src = imageUrl.href;
            image.alt = 'Round prompt';
            image.className = 'max-w-full h-auto max-h-96 rounded-2xl shadow-lg';
            container.replaceChildren(image);
        } else {
            const prompt = document.createElement('div');
            prompt.className = 'text-5xl font-bold text-white text-center';
            prompt.textContent = content;
            container.replaceChildren(prompt);
        }
        document.getElementById('round-title').textContent = `Round ${currentRound} of ${totalRounds}`;

        const input = document.getElementById('answer-input');
        const btn = document.getElementById('submit-btn');

        getSSEConnection().addEventListener('answers', async (e) => {
            if (String(JSON.parse(e.data).data?.round_id) === String(currentRoundId)) {
                await checkIfAllAnswered();
            }
        });

        const submitCurrentAnswer = async () => {
            if (myAnswer || !input.value.trim()) return;
            myAnswer = input.value.trim();
            await fetchJSON(`${BROADCAST_URL}/answers`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content: myAnswer, round_id: currentRoundId, user_id: myUserId })
            });
            input.disabled = btn.disabled = true;
            btn.textContent = '✓ Answer submitted';
        };

        btn.onclick = submitCurrentAnswer;

        let time = roundTime;
        const timer = document.getElementById('timer');
        timer.textContent = time;
        roundInterval = setInterval(async () => {
            timer.textContent = --time;
            await checkIfAllAnswered();

            if (time <= 0) {
                clearInterval(roundInterval);
                await submitCurrentAnswer();
                window.location.replace('/answersvotes/');
            }
        }, 1000);
    }

    document.getElementById('leave-round-btn').onclick = leaveRoom;
    start();
}

if (path.includes('/answersvotes')) {
    let selectedAnswerId = null, voteTime = 30, myUserId = null, voteSubmitted = false;
    const currentRoundId = local.get('currentRoundId');
    let voteInterval = null;
    let users = [];

    async function loadAnswers() {
        const answers = await fetchJSON(`${API_URL}/answers?round_id=eq.${currentRoundId}`);
        const container = document.getElementById('answers-container');
        container.replaceChildren();

        const voteable = answers.filter(a => a.user_id !== myUserId);
        for (let index = voteable.length - 1; index > 0; index--) {
            const swapIndex = Math.floor(Math.random() * (index + 1));
            [voteable[index], voteable[swapIndex]] = [voteable[swapIndex], voteable[index]];
        }
        if (voteable.length === 0) {
            const message = document.createElement('div');
            message.className = 'text-white text-center py-10';
            message.textContent = 'There are no answers to vote for.';
            container.append(message);
            return;
        }

        voteable.forEach(ans => {
            const div = document.createElement('div');
            div.className = 'bg-white/20 rounded-2xl p-6 border-2 border-white/30 cursor-pointer text-white';
            const answerText = document.createElement('p');
            answerText.textContent = ans.content;
            div.append(answerText);
            if (ans.id === selectedAnswerId) {
                div.classList.add('bg-white/40', 'border-white/80');
            }
            div.onclick = () => {
                document.querySelectorAll('#answers-container > div').forEach(d => d.classList.remove('bg-white/40', 'border-white/80'));
                div.classList.add('bg-white/40', 'border-white/80');
                selectedAnswerId = ans.id;
                document.getElementById('submit-vote-btn').disabled = false;
            };
            container.appendChild(div);
        });
    }

    async function checkIfAllVoted() {
        const answers = await fetchJSON(`${API_URL}/answers?round_id=eq.${currentRoundId}`);
        const answerIds = answers.map(a => a.id);
        if (answerIds.length === 0) {
            clearInterval(voteInterval);
            window.location.replace('/ranking/');
            return true;
        }

        const votes = await fetchJSON(`${API_URL}/votes?answer_id=in.(${answerIds.join(',')})`);
        if (votes.some(vote => vote.user_id === myUserId)) {
            voteSubmitted = true;
            const submitButton = document.getElementById('submit-vote-btn');
            submitButton.disabled = true;
            submitButton.textContent = 'Vote submitted, waiting...';
        }
        const eligibleVoters = users
            .filter(user => answers.some(answer => answer.user_id !== user.id))
            .map(user => user.id);
        const voterIds = new Set(votes.map(vote => vote.user_id));
        if (eligibleVoters.every(userId => voterIds.has(userId))) {
            clearInterval(voteInterval);
            window.location.replace('/ranking/');
            return true;
        }
        return false;
    }

    async function init() {
        myUserId = await ensureMyUserId();
        const roomId = local.get('roomId');
        if (!currentRoundId || !myUserId || !roomId) {
            window.location.replace('/createorjoinroom/');
            return;
        }
        users = await fetchJSON(`${API_URL}/users?room_id=eq.${roomId}`);
        if (!users.length) {
            window.location.replace('/createorjoinroom/');
            return;
        }

        getSSEConnection().addEventListener('answers', async (e) => {
            if (String(JSON.parse(e.data).data?.round_id) === String(currentRoundId)) await loadAnswers();
        });

        getSSEConnection().addEventListener('votes', async () => {
            await checkIfAllVoted();
        });

        await loadAnswers();
        if (await checkIfAllVoted()) return;

        let remaining = voteTime;
        const timer = document.getElementById('vote-timer');
        timer.textContent = remaining;
        voteInterval = setInterval(async () => {
            remaining -= 1;
            timer.textContent = remaining;
            if (await checkIfAllVoted()) return;

            if (remaining <= 0) {
                clearInterval(voteInterval);
                if (!voteSubmitted && selectedAnswerId) {
                    await fetchJSON(`${BROADCAST_URL}/votes`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answer_id: selectedAnswerId, user_id: myUserId }) });
                    voteSubmitted = true;
                }
                window.location.replace('/ranking/');
            }
        }, 1000);

        document.getElementById('submit-vote-btn').onclick = async () => {
            if (voteSubmitted || !selectedAnswerId) return;
            const button = document.getElementById('submit-vote-btn');
            button.disabled = true;
            button.textContent = 'Submitting vote...';
            await fetchJSON(`${BROADCAST_URL}/votes`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answer_id: selectedAnswerId, user_id: myUserId }) });
            voteSubmitted = true;
            button.textContent = 'Vote submitted, waiting...';
        };
    }

    document.getElementById('leave-vote-btn').onclick = leaveRoom;
    init();
}

if (path.includes('/ranking')) {
    let countdown = 5;
    const currentRound = parseInt(local.get('currentRound'), 10);
    const totalRounds = parseInt(local.get('totalRounds'), 10);

    async function init() {
        if (!currentRound || !totalRounds || !local.get('roomId')) {
            window.location.replace('/createorjoinroom/');
            return;
        }
        const users = await fetchJSON(`${API_URL}/users?room_id=eq.${local.get('roomId')}`);
        const answers = await fetchJSON(`${API_URL}/answers?round_id=eq.${local.get('currentRoundId')}`);
        const votes = await fetchJSON(`${API_URL}/votes`);

        const scores = {};
        answers.forEach(a => { scores[a.user_id] = 0; });

        votes.forEach(v => {
            const answer = answers.find(a => a.id === v.answer_id);
            if (answer && scores[answer.user_id] !== undefined) {
                scores[answer.user_id] += 1000;
            }
        });

        const voteCounts = {};
        votes.forEach(v => { voteCounts[v.answer_id] = (voteCounts[v.answer_id] || 0) + 1; });

        Object.entries(voteCounts).forEach(([answerId, count]) => {
            const eligibleVotes = users.length - 1;
            if (eligibleVotes > 0 && count / eligibleVotes > 0.8) {
                const answer = answers.find(a => a.id === parseInt(answerId, 10));
                if (answer) {
                    scores[answer.user_id] += Math.floor(scores[answer.user_id] * 0.1);
                }
            }
        });

        const sortedUsers = [...users].sort((a, b) => (scores[b.id] || 0) - (scores[a.id] || 0) || a.username.localeCompare(b.username));

        document.getElementById('round-counter').textContent = `Round ${currentRound} of ${totalRounds}`;

        const ranking = document.getElementById('ranking-list');
        ranking.replaceChildren(...sortedUsers.map(user => {
            const points = scores[user.id] || 0;
            const row = document.createElement('div');
            row.className = 'bg-white/20 rounded-2xl p-4 border border-white/30 backdrop-blur flex items-center justify-between';
            const name = document.createElement('span');
            name.className = 'text-xl font-bold text-white';
            name.textContent = user.username;
            const score = document.createElement('span');
            score.className = 'text-2xl font-bold text-yellow-300';
            score.textContent = `+${points}`;
            row.append(name, score);
            return row;
        }));

        const timer = setInterval(() => {
            document.querySelector('#countdown span').textContent = --countdown;
            if (countdown <= 0) {
                clearInterval(timer);
                if (currentRound + 1 <= totalRounds) {
                    local.set('currentRound', (currentRound + 1).toString());
                    window.location.replace('/round/');
                } else {
                    window.location.replace('/podium/');
                }
            }
        }, 1000);
    }
    init();
}

if (path.includes('/podium')) {
    const roomCode = local.get('roomCode');

    getSSEConnection().addEventListener('start', (e) => {
        const payload = JSON.parse(e.data);
        const tRoomId = payload.roomId || payload.data?.room_id;
        if (String(tRoomId) === String(local.get('roomId'))) {
            local.clearGame();
            window.location.replace(`/round/?code=${roomCode}`);
        }
    });

    (async function init() {
        const roomId = local.get('roomId');
        let currentPartyId = local.get('currentPartyId');

        if (!currentPartyId) {
            const parties = await fetchJSON(`${API_URL}/parties?room_id=eq.${roomId}&order=id.desc&limit=1`);
            currentPartyId = parties[0]?.id;
        }

        const [users, rounds] = await Promise.all([
            fetchJSON(`${API_URL}/users?room_id=eq.${roomId}`),
            currentPartyId ? fetchJSON(`${API_URL}/rounds?party_id=eq.${currentPartyId}`) : []
        ]);

        const roundIds = rounds.map(r => r.id).filter(Boolean);
        const answers = roundIds.length ? await fetchJSON(`${API_URL}/answers?round_id=in.(${roundIds.join(',')})`) : [];

        const answerIds = answers.map(a => a.id).filter(Boolean);
        const votes = answerIds.length ? await fetchJSON(`${API_URL}/votes?answer_id=in.(${answerIds.join(',')})`) : [];

        const scores = Object.fromEntries(users.map(u => [u.id, 0]));

        const answersByRound = Object.groupBy ? Object.groupBy(answers, a => a.round_id) :
            answers.reduce((acc, a) => ((acc[a.round_id] ??= []).push(a), acc), {});

        Object.values(answersByRound).forEach(roundAnswers => {
            const roundScores = Object.fromEntries(users.map(u => [u.id, 0]));
            const roundVotesCount = {};

            roundAnswers.forEach(ans => {
                const ansVotes = votes.filter(v => v.answer_id === ans.id);
                roundVotesCount[ans.id] = ansVotes.length;
                roundScores[ans.user_id] += ansVotes.length * 1000;
            });

            roundAnswers.forEach(ans => {
                const eligibleVotes = users.length - 1;
                if (eligibleVotes > 0 && roundVotesCount[ans.id] / eligibleVotes > 0.8 && roundScores[ans.user_id] > 0) {
                    roundScores[ans.user_id] += Math.floor(roundScores[ans.user_id] * 0.1);
                }
            });

            users.forEach(u => {
                scores[u.id] += roundScores[u.id];
            });
        });

        const sortedUsers = [...users].sort((a, b) =>
            (scores[b.id] - scores[a.id]) || a.username.localeCompare(b.username)
        );

        const updatePodiumPos = (pos, user, fallback) => {
            document.getElementById(`${pos}-name`).textContent = user ? user.username : fallback;
            document.getElementById(`${pos}-score`).textContent = `${scores[user?.id] || 0} points`;
        };
        updatePodiumPos('first', sortedUsers[0], 'Waiting...');
        updatePodiumPos('second', sortedUsers[1], '---');
        updatePodiumPos('third', sortedUsers[2], '---');

        document.getElementById('podium-list').replaceChildren(...sortedUsers.map((user, index) => {
            const row = document.createElement('div');
            row.className = 'bg-white/10 rounded-3xl p-4 border border-white/15 backdrop-blur flex items-center justify-between';
            const details = document.createElement('div');
            const position = document.createElement('p');
            position.className = 'text-sm uppercase text-white/60';
            position.textContent = `${index + 1}${index === 0 ? 'st' : index === 1 ? 'nd' : index === 2 ? 'rd' : 'th'} place`;
            const name = document.createElement('p');
            name.className = 'text-lg font-semibold text-white';
            name.textContent = user.username;
            details.append(position, name);
            const score = document.createElement('span');
            score.className = 'text-2xl font-bold text-amber-200';
            score.textContent = `${scores[user.id] || 0}`;
            row.append(details, score);
            return row;
        }));

        const me = users.find(u => u.token === local.get('token'));
        const newGameBtn = document.querySelector('#new-game-btn');
        if (newGameBtn) {
            newGameBtn.classList.toggle('hidden', !me?.is_host);
            newGameBtn.style.display = me?.is_host ? '' : 'none';
            if (me?.is_host) {
                newGameBtn.addEventListener('click', async () => {
                    const oldParty = await fetchJSON(`${API_URL}/parties?id=eq.${currentPartyId}`);
                    if (oldParty.length > 0) {
                        await fetchJSON(`${API_URL}/rounds?party_id=eq.${currentPartyId}`, { method: 'DELETE' });

                        await fetchJSON(`${API_URL}/parties`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                num_rounds: oldParty[0].num_rounds,
                                max_players: oldParty[0].max_players,
                                round_time: oldParty[0].round_time,
                                room_id: roomId,
                                modality_id: oldParty[0].modality_id
                            })
                        });
                        const newParties = await fetchJSON(`${API_URL}/parties?room_id=eq.${roomId}&order=id.desc&limit=1`);
                        if (newParties.length > 0) {
                            local.set('currentPartyId', newParties[0].id);
                            await startGame();
                        }
                    }
                });
            }
        }

        document.getElementById('leave-podium-btn').onclick = leaveRoom;
    })();
}
