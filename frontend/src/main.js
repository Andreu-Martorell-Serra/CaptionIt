const RAW_BASE = import.meta.env.BASE_URL || '/captionit/';
import { initializeI18n, t } from './i18n.js';

document.addEventListener('DOMContentLoaded', () => {
    initializeI18n();
});
export const BASE = RAW_BASE.endsWith('/') ? RAW_BASE : `${RAW_BASE}/`;

const API_OVERRIDE = import.meta.env.VITE_API_URL;
export const API_BASE = (API_OVERRIDE || `${BASE}api`).replace(/\/+$/, '');
export const PAGE = document.body?.dataset.page || '';

export class ApiError extends Error {
    constructor(status, message) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

export const local = {
    get: (key) => localStorage.getItem(key),
    set: (key, value) => localStorage.setItem(key, value),
    remove: (...keys) => keys.forEach((key) => localStorage.removeItem(key)),
    clearRoom: () => localStorage.removeItem('roomCode'),
};

export async function api(path, { method = 'GET', body } = {}) {
    const options = {
        method,
        credentials: 'include',
        headers: { Accept: 'application/json' },
    };
    if (body !== undefined) {
        options.headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(body);
    }

    let response;
    try {
        response = await fetch(`${API_BASE}${path}`, options);
    } catch {
        throw new ApiError(0, t('Unable to reach the server. Check your connection and try again.'));
    }
    if (response.status === 204) return null;

    const text = await response.text();
    let data = null;
    if (text) {
        try {
            data = JSON.parse(text);
        } catch {
            data = null;
        }
    }
    if (!response.ok) {
        throw new ApiError(response.status, data?.error || `Request failed (${response.status})`);
    }
    return data;
}

export const go = (page = '') => window.location.replace(`${BASE}${page}`);
export const goHome = () => go('');
export const goCreateJoin = () => go('createorjoinroom/');

export function routeState(state) {
    const routes = {
        lobby: 'room',
        answering: 'round',
        voting: 'answersvotes',
        ranking: 'ranking',
        finished: 'podium',
    };
    const target = routes[state?.party?.phase];
    if (target && target !== PAGE) {
        go(`${target}/`);
        return false;
    }
    return Boolean(target);
}

function handleUnauthenticated() {
    local.clearRoom();
    goHome();
}

let sseConnection = null;

export function getSSEConnection() {
    if (!sseConnection || sseConnection.readyState === EventSource.CLOSED) {
        sseConnection = new EventSource(`${API_BASE}/events`, { withCredentials: true });
    }
    return sseConnection;
}

function bindRoomEvents(onUpdate) {
    const events = getSSEConnection();
    events.addEventListener('connected', onUpdate);
    events.addEventListener('game-updated', onUpdate);
    events.addEventListener('game-started', onUpdate);
    events.addEventListener('room-deleted', () => {
        local.clearRoom();
        goCreateJoin();
    });
}

function createRefresher(render) {
    let busy = false;
    let again = false;
    let scheduled = null;

    async function run() {
        if (busy) {
            again = true;
            return;
        }
        busy = true;
        try {
            const next = await api('/state');
            if (routeState(next)) render(next);
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
                handleUnauthenticated();
                return;
            }
            console.error('Unable to refresh the game state:', error);
        } finally {
            busy = false;
            if (again) {
                again = false;
                run();
            }
        }
    }

    function schedule() {
        if (scheduled) return;
        scheduled = setTimeout(() => {
            scheduled = null;
            run();
        }, 40);
    }

    return { run, schedule };
}

function startTimer(initialMs, onTick, onExpire) {
    const end = performance.now() + Math.max(0, Number(initialMs) || 0);
    let stopped = false;
    let expired = false;

    const tick = () => {
        if (stopped) return;
        const remaining = Math.max(0, end - performance.now());
        onTick(remaining);
        if (remaining <= 0) {
            stopped = true;
            if (!expired) {
                expired = true;
                onExpire();
            }
            return;
        }
        setTimeout(tick, 200);
    };
    tick();
    return () => {
        stopped = true;
    };
}

function isHttpUrl(value) {
    try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
        return false;
    }
}

function renderPrompt(container, content) {
    if (isHttpUrl(content)) {
        const image = document.createElement('img');
        image.src = content;
        image.alt = 'Round prompt';
        image.referrerPolicy = 'no-referrer';
        image.className = 'max-w-full h-auto max-h-96 rounded-2xl shadow-lg';
        container.replaceChildren(image);
    } else {
        const prompt = document.createElement('div');
        prompt.className = 'break-words px-2 text-2xl font-bold text-white text-center sm:text-4xl md:text-5xl';
        prompt.textContent = t(content);
        container.replaceChildren(prompt);
    }
}

async function leaveRoom() {
    try {
        await api('/rooms/leave', { method: 'POST' });
    } catch (error) {
        if (!(error instanceof ApiError && error.status === 401)) {
            console.error('Unable to leave the room cleanly:', error);
        }
    }
    local.clearRoom();
    goCreateJoin();
}

function initHome() {
    const form = document.querySelector('form');
    const input = document.querySelector('#username');
    const errorMessage = document.querySelector('.error-message');
    const stored = local.get('username');
    if (stored) input.value = stored;

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        const username = input.value.trim();
        if (!username) {
            errorMessage.textContent = 'Enter a username to continue.';
            return;
        }
        local.set('username', username);
        goCreateJoin();
    });
}

function initCreateOrJoin() {
    const username = local.get('username');
    if (!username) {
        goHome();
        return;
    }
    document.querySelector('#welcome').textContent = `Welcome, ${username}! Choose a room to continue.`;
    document.querySelector('#create-room-btn').addEventListener('click', () => go('configureroom/'));
    document.querySelector('#show-join-btn').addEventListener('click', () => {
        document.querySelector('#join-section').classList.toggle('hidden');
        document.querySelector('#room-code').focus();
    });

    const joinForm = document.querySelector('#join-form');
    const joinError = document.querySelector('#join-error');
    const roomCodeInput = document.querySelector('#room-code');
    const joinButton = joinForm.querySelector('button[type="submit"]');

    joinForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        joinError.textContent = '';
        const code = roomCodeInput.value.trim().toUpperCase();
        if (!code) {
            joinError.textContent = 'Enter the room code.';
            return;
        }
        joinButton.disabled = true;
        joinButton.textContent = 'Joining...';
        try {
            const state = await api('/rooms/join', { method: 'POST', body: { code, username } });
            local.set('roomCode', state.room.code);
            routeState(state);
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
                handleUnauthenticated();
                return;
            }
            joinError.textContent = error.message || 'Unable to join the room.';
            joinButton.disabled = false;
            joinButton.textContent = 'Join room';
        }
    });

    // Si encara hi ha una sessió vàlida, oferim continuar a la sala sense obligar-hi.
    api('/state').then((state) => {
        if (!state?.room?.code) return;
        local.set('roomCode', state.room.code);
        const resumeSection = document.querySelector('#resume-section');
        const resumeCode = document.querySelector('#resume-room-code');
        if (!resumeSection || !resumeCode) return;
        resumeCode.textContent = state.room.code;
        resumeSection.classList.remove('hidden');
        document.querySelector('#resume-room-btn').addEventListener('click', () => {
            routeState(state);
        });
    }).catch((error) => {
        if (!(error instanceof ApiError && error.status === 401)) {
            console.error('Unable to check the existing session:', error);
        }
    });
}

function initConfigureRoom() {
    const username = local.get('username');
    if (!username) {
        goHome();
        return;
    }
    const form = document.querySelector('#config-form');
    const errorMessage = document.querySelector('#config-error');
    const submitButton = form.querySelector('button[type="submit"]');

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        errorMessage.textContent = '';
        const modalityId = Number(document.querySelector('#modality').value);
        const numRounds = Number(document.querySelector('#num-rounds').value);
        const maxPlayers = Number(document.querySelector('#max-players').value);
        const roundTime = Number(document.querySelector('#round-time').value);
        if (!modalityId || !numRounds || !maxPlayers || !roundTime) {
            errorMessage.textContent = 'Choose a game mode, rounds, player limit and duration.';
            return;
        }
        submitButton.disabled = true;
        submitButton.textContent = 'Creating room...';
        try {
            const state = await api('/rooms', {
                method: 'POST',
                body: { username, modalityId, numRounds, maxPlayers, roundTime },
            });
            local.set('roomCode', state.room.code);
            routeState(state);
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
                handleUnauthenticated();
                return;
            }
            errorMessage.textContent = error.message || 'Unable to create the room.';
            submitButton.disabled = false;
            submitButton.textContent = 'Create room';
        }
    });
}

function initRoom() {
    const codeEl = document.querySelector('#coderoom');
    const countEl = document.querySelector('#number-of-players');
    const playerList = document.querySelector('#player-list');
    const playBtn = document.querySelector('#play-game-btn');
    const copyBtn = document.querySelector('#copycoderoom');
    const leaveBtn = document.querySelector('#leave-room-btn');
    const refresher = createRefresher(render);

    function render(state) {
        local.set('roomCode', state.room.code);
        codeEl.textContent = state.room.code;
        countEl.textContent = `${state.room.playerCount}/${state.room.maxPlayers}`;
        playerList.replaceChildren(...state.players.map((player) => {
            const row = document.createElement('div');
            row.className = 'flex items-center justify-between bg-white/20 px-4 py-3 rounded-xl text-white font-medium shadow-sm border border-white/10';
            const name = document.createElement('span');
            name.textContent = player.username;
            row.append(name);
            if (player.isHost) {
                const crown = document.createElement('i');
                crown.className = 'fa-solid fa-crown text-yellow-400 text-lg';
                crown.setAttribute('aria-label', 'Host');
                row.append(crown);
            }
            return row;
        }));
        playBtn.classList.toggle('hidden', !state.me.isHost);
    }

    copyBtn.addEventListener('click', async () => {
        const code = codeEl.textContent.trim();
        if (!code) return;
        try {
            await navigator.clipboard.writeText(code);
        } catch (error) {
            console.error('Unable to copy the room code:', error);
        }
    });

    leaveBtn.addEventListener('click', (event) => {
        event.preventDefault();
        leaveRoom();
    });

    playBtn.addEventListener('click', async () => {
        if (playBtn.disabled) return;
        playBtn.disabled = true;
        try {
            const state = await api('/game/start', { method: 'POST' });
            routeState(state);
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
                handleUnauthenticated();
                return;
            }
            console.error('Unable to start the game:', error);
            playBtn.disabled = false;
            refresher.run();
        }
    });

    bindRoomEvents(refresher.schedule);
    refresher.run();
}

function initRound() {
    const countdownScreen = document.querySelector('#countdown-screen');
    const gameContent = document.querySelector('#game-content');
    const countdownSeconds = document.querySelector('#countdown-seconds');
    const roundTitle = document.querySelector('#round-title');
    const timerEl = document.querySelector('#timer');
    const roundContent = document.querySelector('#round-content');
    const answerInput = document.querySelector('#answer-input');
    const submitBtn = document.querySelector('#submit-btn');
    const errorEl = document.querySelector('#round-error');
    const leaveBtn = document.querySelector('#leave-round-btn');

    let currentState = null;
    let currentRoundKey = '';
    let stopTimer = null;
    let submitting = false;
    const refresher = createRefresher(render);

    function render(state) {
        if (stopTimer) {
            stopTimer();
            stopTimer = null;
        }
        currentState = state;
        const { party, round, myAnswer } = state;
        const roundKey = `${party.round}:${round.number}`;
        if (roundKey !== currentRoundKey) {
            currentRoundKey = roundKey;
            answerInput.value = '';
            errorEl.textContent = '';
        }
        roundTitle.textContent = `Round ${party.round} of ${party.numRounds}`;
        renderPrompt(roundContent, round.content);

        if (myAnswer) {
            answerInput.value = myAnswer.content;
            answerInput.disabled = true;
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fa-solid fa-check mr-2"></i>Answer submitted';
        } else {
            answerInput.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane mr-2"></i>Submit answer';
            submitBtn.disabled = submitting || !answerInput.value.trim();
        }

        const roundMs = party.roundTime * 1000;
        stopTimer = startTimer(party.answerRemainingMs, (remaining) => {
            const countdownRemaining = Math.max(0, remaining - roundMs);
            if (countdownRemaining > 0) {
                countdownScreen.classList.remove('hidden');
                gameContent.classList.add('hidden');
                countdownSeconds.textContent = Math.ceil(countdownRemaining / 1000);
            } else {
                countdownScreen.classList.add('hidden');
                gameContent.classList.remove('hidden');
                timerEl.textContent = Math.max(0, Math.ceil(remaining / 1000));
            }
        }, () => {
            refresher.run();
        });
    }

    answerInput.addEventListener('input', () => {
        if (!currentState || currentState.myAnswer) return;
        submitBtn.disabled = submitting || !answerInput.value.trim();
        errorEl.textContent = '';
    });

    submitBtn.addEventListener('click', async () => {
        if (submitting || !currentState || currentState.myAnswer) return;
        const content = answerInput.value.trim();
        if (!content) return;
        submitting = true;
        submitBtn.disabled = true;
        errorEl.textContent = '';
        try {
            const state = await api('/game/answer', { method: 'POST', body: { content } });
            submitting = false;
            if (routeState(state)) render(state);
        } catch (error) {
            submitting = false;
            if (error instanceof ApiError && error.status === 401) {
                handleUnauthenticated();
                return;
            }
            errorEl.textContent = error.message || 'Unable to submit the answer.';
            if (error instanceof ApiError && error.status === 409) {
                refresher.run();
            } else if (currentState && !currentState.myAnswer) {
                submitBtn.disabled = !answerInput.value.trim();
            }
        }
    });

    leaveBtn.addEventListener('click', () => leaveRoom());
    bindRoomEvents(refresher.schedule);
    refresher.run();
}

function initVoting() {
    const answersContainer = document.querySelector('#answers-container');
    const submitBtn = document.querySelector('#submit-vote-btn');
    const leaveBtn = document.querySelector('#leave-vote-btn');
    const timerEl = document.querySelector('#vote-timer');
    const statusEl = document.querySelector('#vote-status');
    const errorEl = document.querySelector('#vote-error');

    let currentState = null;
    let selectedAnswerId = null;
    let optionOrder = [];
    let optionsSignature = '';
    let stopTimer = null;
    let submitting = false;
    const refresher = createRefresher(render);

    function shuffleIds(ids) {
        const copy = [...ids];
        for (let index = copy.length - 1; index > 0; index--) {
            const swapIndex = Math.floor(Math.random() * (index + 1));
            [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
        }
        return copy;
    }

    function updateControls() {
        if (!currentState) return;
        const voted = Boolean(currentState.myVote);
        submitBtn.disabled = submitting || voted || !selectedAnswerId;
        if (voted) {
            submitBtn.innerHTML = '<i class="fa-solid fa-check mr-2"></i>Vote submitted, waiting...';
        } else if (submitting) {
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner mr-2"></i>Submitting vote...';
        } else {
            submitBtn.innerHTML = '<i class="fa-solid fa-hand-pointer mr-2"></i>Submit vote';
        }
        answersContainer.querySelectorAll('[data-answer-id]').forEach((node) => {
            const selected = Number(node.dataset.answerId) === selectedAnswerId;
            node.classList.toggle('bg-white/40', selected);
            node.classList.toggle('border-white/80', selected);
            node.classList.toggle('cursor-not-allowed', voted);
            node.classList.toggle('opacity-80', voted);
        });
    }

    function render(state) {
        if (stopTimer) {
            stopTimer();
            stopTimer = null;
        }
        currentState = state;
        const options = state.voteOptions || [];
        const votedAnswerId = state.myVote?.answerId ?? null;
        if (votedAnswerId !== null) selectedAnswerId = votedAnswerId;
        if (!options.some((option) => option.id === selectedAnswerId)) selectedAnswerId = null;
        errorEl.textContent = '';

        const signature = options.map((option) => option.id).join(',');
        if (signature !== optionsSignature) {
            optionsSignature = signature;
            optionOrder = shuffleIds(options.map((option) => option.id));
        }
        const byId = new Map(options.map((option) => [option.id, option]));
        const ordered = optionOrder.map((id) => byId.get(id)).filter(Boolean);

        if (ordered.length === 0) {
            const message = document.createElement('div');
            message.className = 'text-white text-center py-10';
            message.textContent = 'There are no answers to vote for.';
            answersContainer.replaceChildren(message);
        } else {
            answersContainer.replaceChildren(...ordered.map((option) => {
                const card = document.createElement('div');
                card.className = 'bg-white/20 rounded-2xl p-6 border-2 border-white/30 text-white transition';
                card.dataset.answerId = String(option.id);
                if (!votedAnswerId) card.classList.add('cursor-pointer');
                const text = document.createElement('p');
                text.textContent = option.content;
                card.append(text);
                card.addEventListener('click', () => {
                    if (!currentState || currentState.myVote) return;
                    selectedAnswerId = option.id;
                    updateControls();
                });
                return card;
            }));
        }

        const votedCount = state.votedCount ?? 0;
        const eligibleCount = state.eligibleVoterCount ?? 0;
        statusEl.textContent = votedAnswerId
            ? `Vote registered. ${votedCount} of ${eligibleCount} votes received.`
            : `${votedCount} of ${eligibleCount} votes received.`;

        updateControls();
        stopTimer = startTimer(state.party.voteRemainingMs, (remaining) => {
            timerEl.textContent = Math.max(0, Math.ceil(remaining / 1000));
        }, () => {
            refresher.run();
        });
    }

    submitBtn.addEventListener('click', async () => {
        if (submitting || !currentState || currentState.myVote || !selectedAnswerId) return;
        submitting = true;
        errorEl.textContent = '';
        updateControls();
        try {
            const state = await api('/game/vote', { method: 'POST', body: { answerId: selectedAnswerId } });
            submitting = false;
            if (routeState(state)) render(state);
        } catch (error) {
            submitting = false;
            if (error instanceof ApiError && error.status === 401) {
                handleUnauthenticated();
                return;
            }
            errorEl.textContent = error.message || 'Unable to submit the vote.';
            if (error instanceof ApiError && error.status === 409) {
                refresher.run();
            } else {
                updateControls();
            }
        }
    });

    leaveBtn.addEventListener('click', () => leaveRoom());
    bindRoomEvents(refresher.schedule);
    refresher.run();
}

function initRanking() {
    const roundCounter = document.querySelector('#round-counter');
    const rankingList = document.querySelector('#ranking-list');
    const countdownSpan = document.querySelector('#countdown span');

    let stopTimer = null;
    const refresher = createRefresher(render);

    function render(state) {
        if (stopTimer) {
            stopTimer();
            stopTimer = null;
        }
        const { party, players } = state;
        const scores = state.roundScores || {};
        const scoreOf = (player) => Number(scores[String(player.id)] ?? 0);
        const sorted = [...players].sort((a, b) => scoreOf(b) - scoreOf(a) || a.username.localeCompare(b.username));

        roundCounter.textContent = `Round ${party.round} of ${party.numRounds}`;
        rankingList.replaceChildren(...sorted.map((player) => {
            const row = document.createElement('div');
            row.className = 'bg-white/20 rounded-2xl p-4 border border-white/30 backdrop-blur flex items-center justify-between';
            const name = document.createElement('span');
            name.className = 'text-xl font-bold text-white';
            name.textContent = player.username;
            const score = document.createElement('span');
            score.className = 'text-2xl font-bold text-yellow-300';
            score.textContent = `+${scoreOf(player)}`;
            row.append(name, score);
            return row;
        }));

        stopTimer = startTimer(party.rankingRemainingMs, (remaining) => {
            countdownSpan.textContent = Math.max(0, Math.ceil(remaining / 1000));
        }, () => {
            refresher.run();
        });
    }

    bindRoomEvents(refresher.schedule);
    refresher.run();
}

function initPodium() {
    const podiumList = document.querySelector('#podium-list');
    const newGameBtn = document.querySelector('#new-game-btn');
    const leaveBtn = document.querySelector('#leave-podium-btn');
    const errorEl = document.querySelector('#podium-error');

    let currentState = null;
    let starting = false;
    const refresher = createRefresher(render);

    function render(state) {
        currentState = state;
        errorEl.textContent = '';
        const { players } = state;
        const scores = state.totalScores || {};
        const scoreOf = (player) => Number(scores[String(player.id)] ?? 0);
        const sorted = [...players].sort((a, b) => scoreOf(b) - scoreOf(a) || a.username.localeCompare(b.username));

        const setPosition = (position, player, fallback) => {
            document.querySelector(`#${position}-name`).textContent = player ? player.username : fallback;
            document.querySelector(`#${position}-score`).textContent = `${player ? scoreOf(player) : 0} points`;
        };
        setPosition('first', sorted[0], 'Waiting...');
        setPosition('second', sorted[1], '---');
        setPosition('third', sorted[2], '---');

        podiumList.replaceChildren(...sorted.map((player, index) => {
            const row = document.createElement('div');
            row.className = 'bg-white/10 rounded-3xl p-4 border border-white/15 backdrop-blur flex items-center justify-between';
            const details = document.createElement('div');
            const position = document.createElement('p');
            position.className = 'text-sm uppercase text-white/60';
            const suffix = index === 0 ? 'st' : index === 1 ? 'nd' : index === 2 ? 'rd' : 'th';
            position.textContent = `${index + 1}${suffix} place`;
            const name = document.createElement('p');
            name.className = 'text-lg font-semibold text-white';
            name.textContent = player.username;
            details.append(position, name);
            const score = document.createElement('span');
            score.className = 'text-2xl font-bold text-amber-200';
            score.textContent = `${scoreOf(player)}`;
            row.append(details, score);
            return row;
        }));

        newGameBtn.classList.toggle('hidden', !state.me.isHost);
        newGameBtn.disabled = starting;
    }

    newGameBtn.addEventListener('click', async () => {
        if (starting || !currentState?.me?.isHost) return;
        starting = true;
        newGameBtn.disabled = true;
        errorEl.textContent = '';
        try {
            const state = await api('/game/start', { method: 'POST' });
            starting = false;
            routeState(state);
        } catch (error) {
            starting = false;
            newGameBtn.disabled = false;
            if (error instanceof ApiError && error.status === 401) {
                handleUnauthenticated();
                return;
            }
            errorEl.textContent = error.message || 'Unable to start a new game.';
            refresher.run();
        }
    });

    leaveBtn.addEventListener('click', () => leaveRoom());
    bindRoomEvents(refresher.schedule);
    refresher.run();
}

switch (PAGE) {
    case 'home':
        initHome();
        break;
    case 'createorjoinroom':
        initCreateOrJoin();
        break;
    case 'configureroom':
        initConfigureRoom();
        break;
    case 'room':
        initRoom();
        break;
    case 'round':
        initRound();
        break;
    case 'answersvotes':
        initVoting();
        break;
    case 'ranking':
        initRanking();
        break;
    case 'podium':
        initPodium();
        break;
    default:
        break;
}
