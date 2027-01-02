// js/records.js — 브레인 아르고스 공통 기록 / 닉네임 / 기준 기록 모듈

const SUPABASE_URL = 'https://sgnelbxyxwdapywnhwfg.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_zt8lJgShKQtF3pmUo5flXQ_c0nT49Y8';

let _sb = null;
let _currentUser = null;
let _currentProfile = null;
let _initPromise = null;

const PROFILE_CACHE_KEY = 'ba_cached_profile';

function saveProfileCache(profile) {
    try {
        if (profile && profile.nickname) {
            localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
        } else {
            localStorage.removeItem(PROFILE_CACHE_KEY);
        }
    } catch (_) { }
}

function getCachedProfile() {
    try {
        const raw = localStorage.getItem(PROFILE_CACHE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (_) {
        return null;
    }
}

// 1) Supabase 초기화 + 익명 자동 로그인 (중복 호출 방지)
async function initBrainArgosRecords(force = false) {
    if (!window.supabase) {
        console.warn('Supabase CDN 스크립트가 먼저 로드되어야 합니다.');
        return null;
    }
    if (!force && _sb && _currentUser) {
        return _currentUser;
    }
    if (!force && _initPromise) {
        return _initPromise;
    }

    _initPromise = (async () => {
        if (!_sb) {
            _sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        }

        const hash = window.location.hash || '';
        const search = window.location.search || '';
        if (hash.includes('identity_already_exists') || search.includes('identity_already_exists')) {
            window.history.replaceState({}, document.title, window.location.pathname);
            return await signInWithGoogle(false);
        }

        if (!_sb.__baAuthBound) {
            _sb.__baAuthBound = true;
            _sb.auth.onAuthStateChange(async (_event, session) => {
                _currentUser = session?.user || null;
                if (_currentUser) {
                    await fetchMyProfile();
                } else {
                    _currentProfile = null;
                }
            });
        }

        const { data: sessionData } = await _sb.auth.getSession();
        if (sessionData && sessionData.session) {
            _currentUser = sessionData.session.user;
        } else {
            const { data: anonData, error } = await _sb.auth.signInAnonymously();
            if (error) {
                console.error('익명 로그인 실패:', error.message);
                return null;
            }
            _currentUser = anonData.user;
        }

        await fetchMyProfile();
        return _currentUser;
    })();

    try {
        return await _initPromise;
    } finally {
        _initPromise = null;
    }
}

// 2) 내 프로필(닉네임, 칭호 등) 조회
async function fetchMyProfile() {
    if (!_sb || !_currentUser) return null;
    const { data } = await _sb
        .from('user_profiles')
        .select('*')
        .eq('user_id', _currentUser.id)
        .maybeSingle();

    _currentProfile = data || null;
    saveProfileCache(_currentProfile);
    return _currentProfile;
}

// 금지어 / 사칭 방지 목록
const BANNED_NICK_WORDS = [
    '운영자', '관리자', 'admin', 'master', '브레인아르고스',
    '시발', '씨발', '병신', '개새', '존나', '좆', '섹스', '야동',
    'gm', 'moderator', 'mod', 'staff', 'support',
    'official', 'system', 'root', 'owner', 'developer',
    'dev', '개발자', '공식', '아르고스팀', 'brainargos',
    '씨팔', '시팔', 'ㅅㅂ', 'ㅆㅂ', '병싄',
    'ㅂㅅ', '개새끼', '새끼', '개색', '개자식',
    'ㅈㄴ', '존니', '미친놈', '미친년',
    '꺼져', '닥쳐', '뒤져', '디져', '죽어라',
    '느금', '느개비', '니애미', '니애비', '애미',
    '애비', '엠창', 'ㄴㄱㅁ', 'ㅅㄲ', '지랄',
    'ㅈㄹ', '옘병', '염병', '호구', '찐따',
    'sex', 'porn', 'xxx', '자위', '자지',
    '보지', 'ㅈㅈ', 'ㅂㅈ', '떡치', '야사',
    '조건만남', '성매매', '원조교제', '변태', '음란',
    '한남', '한녀', '김치녀', '틀딱', '급식충',
    '맘충', '일베', '메갈', '워마드', '장애인비하',
    '흑형', '쪽바리', '짱깨', '김치맨', '느개',
    '토토', '카지노', '바카라', '슬롯머신', '먹튀',
    '대출', '텔레그램', '카톡문의', '광고', '홍보',
    'null', 'undefined', 'anonymous', 'guest', '익명',
    '테스트', 'test', 'script', 'http', 'https'
];

function validateNickname(raw) {
    const clean = (raw || '').trim();
    if (clean.length < 2 || clean.length > 10) {
        return { ok: false, message: '닉네임은 2~10자로 입력해 주세요.' };
    }

    if (!/^[가-힣a-zA-Z0-9]+$/.test(clean)) {
        return { ok: false, message: '닉네임은 한글, 영문, 숫자만 사용할 수 있습니다. (자음/모음 불가)' };
    }

    const normalized = clean.toLowerCase().replace(/[\s._\-*]/g, '');
    if (BANNED_NICK_WORDS.some(w => normalized.includes(w.toLowerCase()))) {
        return { ok: false, message: '사용할 수 없는 단어가 포함되어 있습니다.' };
    }

    return { ok: true, value: clean };
}

// 3) 닉네임 최초 등록 / 변경
const RESERVED_NICK_CONFIG = Object.freeze({
    names: ['argos', '아르고스', '운영자', '관리자', 'admin'],
    ownerUserId: 'a7c634f0-bcd2-4d72-adf0-26198064651d'
});

async function saveNickname(nickname, icon = null) {
    const check = validateNickname(nickname);
    if (!check.ok) {
        return check;
    }
    const clean = check.value;
    if (!_sb || !_currentUser) {
        await initBrainArgosRecords();
    }

    const lowerNick = clean.toLowerCase();
    const isOwner = Boolean(_currentUser?.id && _currentUser.id === RESERVED_NICK_CONFIG.ownerUserId);

    if (RESERVED_NICK_CONFIG.names.includes(lowerNick) && !isOwner) {
        return { ok: false, message: '사용할 수 없는 닉네임입니다.' };
    }

    const payload = {
        user_id: _currentUser.id,
        nickname: clean,
        updated_at: new Date().toISOString()
    };
    if (icon) {
        payload.avatar_icon = icon;
    } else if (!_currentProfile?.avatar_icon) {
        payload.avatar_icon = 'argos_1';
    }

    const { data, error } = await _sb
        .from('user_profiles')
        .upsert(payload, { onConflict: 'user_id' })
        .select()
        .single();

    if (error) {
        if (error.code === '23505') {
            return { ok: false, message: '이미 사용 중인 닉네임입니다.' };
        }
        return { ok: false, message: error.message };
    }

    await _sb.rpc('sync_my_nickname_to_records', { p_new_nick: clean });

    _currentProfile = data;
    saveProfileCache(_currentProfile);
    return { ok: true, profile: data };
}

// 4) 특정 맵의 현재 기준 기록 / 최초 개척자 / 방어 횟수 불러오기
async function getStageRecord(gameId, difficulty, stageNo) {
    if (!_sb) await initBrainArgosRecords();
    const { data, error } = await _sb
        .from('stage_records')
        .select('*')
        .eq('game_id', gameId)
        .eq('difficulty', difficulty)
        .eq('stage_no', stageNo)
        .maybeSingle();

    if (error) {
        console.error('기록 조회 실패:', error.message);
        return null;
    }
    return data;
}

// 5) 클리어 시 기록 제출
async function submitStageRecord({ gameId, difficulty, stageNo, mapVersion = 1, clearMs, noHint = false, minMs = 1500 }) {
    if (!_sb || !_currentUser) await initBrainArgosRecords();
    if (!_currentProfile) {
        return { status: 'NO_NICKNAME' };
    }

    const { data, error } = await _sb.rpc('submit_stage_record', {
        p_game_id: gameId,
        p_difficulty: difficulty,
        p_stage_no: stageNo,
        p_map_version: mapVersion,
        p_clear_ms: Math.round(clearMs),
        p_no_hint: !!noHint,
        p_min_ms: minMs
    });

    if (error) {
        console.error('기록 제출 오류:', error.message);
        return { status: 'ERROR', message: error.message };
    }
    if (!data || typeof data !== 'object') {
        return { status: 'EMPTY_RESPONSE', data: data ?? null };
    }
    return data;
}

function notifyAuthError(message) {
    console.error('구글 인증 오류:', message);
    if (typeof window.baShowToast === 'function') {
        window.baShowToast(message);
    } else if (typeof window.baShareToast === 'function') {
        window.baShareToast(message);
    }
}

function isInAppBrowser() {
    const ua = navigator.userAgent || '';
    return /KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER\(inapp/i.test(ua);
}

function blockIfInAppBrowser() {
    if (!isInAppBrowser()) return false;

    const ua = navigator.userAgent || '';
    const targetUrl = window.location.href;

    if (/KAKAOTALK/i.test(ua)) {
        window.location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(targetUrl);
        return true;
    }

    if (/Android/i.test(ua)) {
        const cleanUrl = targetUrl.replace(/^https?:\/\//i, '');
        window.location.href = `intent://${cleanUrl}#Intent;scheme=https;package=com.android.chrome;end`;
        return true;
    }

    notifyAuthError('인앱 브라우저에서는 구글 로그인이 차단됩니다. 우측 상단 메뉴에서 Safari로 열어 주세요.');
    return true;
}

// 6) 구글 계정 연동 상태 확인 / 최초 연동 / 기존 계정 불러오기
async function getGoogleLinkStatus() {
    if (!_sb || !_currentUser) await initBrainArgosRecords();
    const user = _currentUser;
    if (!user) return { linked: false, email: null };

    const googleIdentity = user.identities?.find(id => id.provider === 'google');
    return {
        linked: Boolean(googleIdentity),
        email: googleIdentity?.identity_data?.email || user.email || null
    };
}

async function linkGoogleAccount() {
    if (!_sb) await initBrainArgosRecords();
    const { data, error } = await _sb.auth.linkIdentity({
        provider: 'google',
        options: {
            redirectTo: window.location.origin + window.location.pathname,
            queryParams: {
                prompt: 'select_account'
            }
        }
    });

    if (error) {
        if (error.message?.includes('already linked') || error.message?.includes('identity_already_exists')) {
            return await signInWithGoogle(false);
        }
        notifyAuthError(`구글 로그인 중 오류가 발생했습니다: ${error.message}`);
        return { ok: false, error };
    }
    return { ok: true, data };
}

async function signInWithGoogle(forceSelect = true) {
    if (blockIfInAppBrowser()) return { ok: false, reason: 'IN_APP_BROWSER' };
    if (!_sb) await initBrainArgosRecords();
    const options = {
        redirectTo: window.location.origin + window.location.pathname
    };
    if (forceSelect) {
        options.queryParams = { prompt: 'select_account' };
    }
    const { data, error } = await _sb.auth.signInWithOAuth({
        provider: 'google',
        options
    });
    if (error) {
        notifyAuthError(`구글 로그인 중 오류가 발생했습니다: ${error.message}`);
        return { ok: false, error };
    }
    return { ok: true, data };
}

async function loginOrLinkGoogle() {
    if (blockIfInAppBrowser()) return { ok: false, reason: 'IN_APP_BROWSER' };
    if (!_sb || !_currentUser) await initBrainArgosRecords();

    if (typeof window.baBackupLocalBeforeAuth === 'function') {
        window.baBackupLocalBeforeAuth();
    }

    return await signInWithGoogle(true);
}

async function signOutGoogle({ clearLocalData = false } = {}) {
    if (!_sb) await initBrainArgosRecords();
    try {
        const { error } = await _sb.auth.signOut();
        if (error) return { ok: false, message: error.message };
        saveProfileCache(null);
        const helpers = window.BrainArgosHelpers;
        Object.keys(localStorage).forEach((key) => {
            const isAuthToken = key.startsWith('sb-') && key.endsWith('-auth-token');
            const isLocalGameData = clearLocalData && (key.startsWith('brain_argos_') || key.startsWith('ba_'));
            if (isAuthToken || isLocalGameData) {
                if (helpers && typeof helpers.safeRemove === 'function') {
                    helpers.safeRemove(key);
                } else {
                    localStorage.removeItem(key);
                }
            }
        });
        try {
            sessionStorage.removeItem('ba_pre_auth_snapshot');
        } catch (_) { }
        window.location.reload();
        return { ok: true };
    } catch (err) {
        return { ok: false, message: err.message || String(err) };
    }
}

// 7) 내 아르고스 단계 및 난이도별 클리어 현황 조회
async function getMyArgosProgress() {
    if (!_sb || !_currentUser) await initBrainArgosRecords();
    const { data, error } = await _sb.rpc('refresh_my_argos_stage');
    if (error) {
        console.error('단계 조회 실패:', error.message);
        return null;
    }
    if (_currentProfile && data) {
        _currentProfile.avatar_icon = data.avatar_icon;
        _currentProfile.equipped_frame = data.equipped_frame;
        saveProfileCache(_currentProfile);
    }
    return data && typeof data === 'object' ? data : null;
}

// 8) 특정 게임·난이도에서 이미 깬 스테이지 번호 목록 가져오기 (재출제 방지용)
async function getClearedStages(gameId, difficulty) {
    if (!_sb || !_currentUser) await initBrainArgosRecords();
    const { data, error } = await _sb
        .from('user_cleared_stages')
        .select('stage_no')
        .eq('user_id', _currentUser.id)
        .eq('game_id', gameId)
        .eq('difficulty', difficulty.toLowerCase());

    if (error) {
        console.error('클리어 목록 조회 실패:', error.message);
        return [];
    }
    return (data || []).map(row => row.stage_no);
}

// 9) 맵 클리어 기록 (중복 제외 + 자동 승급 판정 + 오류 로깅)
async function recordStageClear(gameId, difficulty, stageNo) {
    if (!_sb || !_currentUser) await initBrainArgosRecords();
    const { data, error } = await _sb.rpc('record_stage_clear', {
        p_game_id: gameId,
        p_difficulty: difficulty.toLowerCase(),
        p_stage_no: stageNo
    });

    if (error) {
        console.error('맵 클리어 기록 실패:', error.message);
        return { ok: false, message: error.message };
    }

    const safeData = data && typeof data === 'object' ? data : {};
    if (_currentProfile && safeData.progress) {
        _currentProfile.avatar_icon = safeData.progress.avatar_icon;
        _currentProfile.equipped_frame = safeData.progress.equipped_frame;
        saveProfileCache(_currentProfile);
    }
    return { ok: true, ...safeData };
}

async function fetchGameChampions() {
    if (!_sb) await initBrainArgosRecords();

    const { data, error } = await _sb.rpc('get_game_champions');
    if (error) {
        console.error('게임별 1위 조회 오류:', error.message);
        return {};
    }

    const map = {};
    (data || []).forEach(row => {
        map[row.game_id] = row;
    });
    return map;
}

// 10) 스테이지 평균 클리어 시간 조회
async function getStageAvg(gameId, stageKey) {
    if (!_sb) await initBrainArgosRecords();
    const { data, error } = await _sb
        .from('stage_stats')
        .select('clear_count, total_ms')
        .eq('game', gameId)
        .eq('stage_key', stageKey)
        .maybeSingle();

    if (error || !data || data.clear_count <= 0) return null;
    return {
        avgMs: Math.round(data.total_ms / data.clear_count),
        clearCount: data.clear_count
    };
}

// 11) 스테이지 평균 클리어 시간 누적 저장
async function submitStageAvg(gameId, stageKey, clearMs) {
    if (!_sb) await initBrainArgosRecords();
    const { data, error } = await _sb.rpc('record_stage_avg', {
        p_game: gameId,
        p_stage_key: stageKey,
        p_clear_ms: Math.round(clearMs)
    });

    if (error || !data || !data.length) return null;
    return {
        avgMs: Math.round(data[0].avg_ms),
        clearCount: data[0].clear_count
    };
}

const SENSE_RECORD_META = Object.freeze({
    ba_gold_flash_4x4_best: 'lower',
    ba_point_balance_level_best: 'higher',
    ba_odd_hue_best: 'higher',
    ba_number_sprint_best: 'lower',
    ba_breath_10s_best: 'lower',
    ba_afterimage_best: 'higher'
});

function mergeSenseRecords(localObj = {}, remoteObj = {}) {
    const merged = { ...(remoteObj && typeof remoteObj === 'object' ? remoteObj : {}) };

    if (localObj && typeof localObj === 'object') {
        Object.keys(localObj).forEach((key) => {
            if (!(key in SENSE_RECORD_META) && !(key in merged)) {
                merged[key] = localObj[key];
            }
        });
    }

    Object.keys(SENSE_RECORD_META).forEach((key) => {
        const mode = SENSE_RECORD_META[key];
        const lRaw = localObj ? localObj[key] : undefined;
        const rRaw = remoteObj ? remoteObj[key] : undefined;
        const lNum = lRaw !== undefined && lRaw !== null && lRaw !== '' ? Number(lRaw) : NaN;
        const rNum = rRaw !== undefined && rRaw !== null && rRaw !== '' ? Number(rRaw) : NaN;

        if (!Number.isNaN(lNum) && !Number.isNaN(rNum)) {
            merged[key] = mode === 'lower' ? String(Math.min(lNum, rNum)) : String(Math.max(lNum, rNum));
        } else if (!Number.isNaN(rNum)) {
            merged[key] = String(rNum);
        } else if (!Number.isNaN(lNum)) {
            merged[key] = String(lNum);
        }
    });
    return merged;
}

async function syncLocalAndCloudState(localSnapshot) {
    if (!_sb || !_currentUser) await initBrainArgosRecords();
    if (!_sb || !_currentUser || _currentUser.is_anonymous) {
        return { ok: false, reason: 'NOT_LINKED' };
    }

    const { data: existing, error: selErr } = await _sb
        .from('user_sync_state')
        .select('sense_records, tokens, last_checkin')
        .eq('user_id', _currentUser.id)
        .maybeSingle();

    if (selErr) {
        console.error('동기화 조회 실패:', selErr.message);
        return { ok: false, message: selErr.message };
    }

    const remoteRecords = existing?.sense_records || {};
    const localRecords = localSnapshot?.senseRecords || {};
    const mergedRecords = mergeSenseRecords(localRecords, remoteRecords);

    const localTokens = Math.max(0, Number(localSnapshot?.tokens || 0));
    const remoteTokens = Math.max(0, Number(existing?.tokens || 0));
    const mergedTokens = Math.max(localTokens, remoteTokens);

    const localCheckin = localSnapshot?.lastCheckin || '';
    const remoteCheckin = existing?.last_checkin || '';
    const mergedCheckin = remoteCheckin > localCheckin ? remoteCheckin : localCheckin;

    const { data: saved, error: upErr } = await _sb
        .from('user_sync_state')
        .upsert(
            {
                user_id: _currentUser.id,
                sense_records: mergedRecords,
                tokens: mergedTokens,
                last_checkin: mergedCheckin || null,
                updated_at: new Date().toISOString()
            },
            { onConflict: 'user_id' }
        )
        .select('sense_records, tokens, last_checkin')
        .single();

    if (upErr) {
        console.error('동기화 저장 실패:', upErr.message);
        return { ok: false, message: upErr.message };
    }

    return { ok: true, state: saved };
}

// 12) 퍼즐 게임 공용 통계(난이도별 최고 기록 · 무힌트 완주) 구글 계정 동기화
function mergePuzzleStats(localStats = {}, remoteStats = {}) {
    const lBest = (localStats && localStats.bestMsByDiff) || {};
    const rBest = (remoteStats && remoteStats.bestMsByDiff) || {};
    const mergedBest = {};
    const allDiffs = new Set([...Object.keys(lBest), ...Object.keys(rBest)]);

    allDiffs.forEach((diff) => {
        const lv = Number(lBest[diff]);
        const rv = Number(rBest[diff]);
        const lOk = Number.isFinite(lv) && lv > 0;
        const rOk = Number.isFinite(rv) && rv > 0;
        if (lOk && rOk) mergedBest[diff] = Math.min(lv, rv);
        else if (lOk) mergedBest[diff] = lv;
        else if (rOk) mergedBest[diff] = rv;
    });

    const lNoHint = Math.max(0, Number(localStats?.noHintClears || 0));
    const rNoHint = Math.max(0, Number(remoteStats?.noHintClears || 0));

    return {
        bestMsByDiff: mergedBest,
        noHintClears: Math.max(lNoHint, rNoHint)
    };
}

async function syncPuzzleStats(gameId, localStats) {
    if (!_sb || !_currentUser) await initBrainArgosRecords();
    if (!_sb || !_currentUser || _currentUser.is_anonymous) {
        return { ok: false, reason: 'NOT_LINKED', stats: localStats };
    }

    const storageKey = `puzzle_stats_${gameId}`;
    const { data: existing, error: selErr } = await _sb
        .from('user_sync_state')
        .select('sense_records, tokens, last_checkin')
        .eq('user_id', _currentUser.id)
        .maybeSingle();

    if (selErr) {
        console.error('퍼즐 통계 조회 실패:', selErr.message);
        return { ok: false, stats: localStats };
    }

    const remoteBag = (existing && existing.sense_records && typeof existing.sense_records === 'object')
        ? { ...existing.sense_records }
        : {};
    const mergedStats = mergePuzzleStats(localStats, remoteBag[storageKey] || {});
    remoteBag[storageKey] = mergedStats;

    const { error: upErr } = await _sb
        .from('user_sync_state')
        .upsert(
            {
                user_id: _currentUser.id,
                sense_records: remoteBag,
                tokens: Math.max(0, Number(existing?.tokens || 0)),
                last_checkin: existing?.last_checkin || null,
                updated_at: new Date().toISOString()
            },
            { onConflict: 'user_id' }
        );

    if (upErr) {
        console.error('퍼즐 통계 저장 실패:', upErr.message);
        return { ok: false, stats: mergedStats };
    }

    return { ok: true, stats: mergedStats };
}

// 13) 난이도별 유저 평균 조회 (간단 캐시 포함) & 제출
const _diffAvgCache = {};

async function getDiffAvgCached(gameId, diffKey, forceRefresh = false) {
    const cacheKey = `${gameId}:${diffKey}`;
    if (!forceRefresh && _diffAvgCache[cacheKey] !== undefined) {
        return _diffAvgCache[cacheKey];
    }
    const res = await getStageAvg(gameId, diffKey);
    _diffAvgCache[cacheKey] = res;
    return res;
}

async function submitDiffAvg(gameId, diffKey, clearMs) {
    const res = await submitStageAvg(gameId, diffKey, clearMs);
    if (res) {
        _diffAvgCache[`${gameId}:${diffKey}`] = res;
    }
    return res;
}

// 14) 랭킹모드 기록 제출 · 순위표 · 왕좌 · 영구 훈장 API (8단계)
async function submitRankingRecord(gameId, scoreValue, scoreType = 'time_asc', detailJson = {}) {
    if (!_sb || !_currentUser) await initBrainArgosRecords();
    if (!_currentProfile) {
        return { ok: false, status: 'NO_NICKNAME' };
    }
    const { data, error } = await _sb.rpc('submit_ranking_record', {
        p_game_id: gameId,
        p_score_value: Number(scoreValue),
        p_score_type: scoreType,
        p_detail_json: detailJson || {}
    });
    if (error) {
        console.error('랭킹 기록 제출 오류:', error.message);
        return { ok: false, status: 'ERROR', message: error.message };
    }
    return data || { ok: false, status: 'EMPTY_RESPONSE' };
}

async function getGameRanking(gameId, scoreType = 'time_asc', limit = 20) {
    if (!_sb) await initBrainArgosRecords();
    const ascending = scoreType !== 'score_desc';
    const { data, error } = await _sb
        .from('ranking_entries')
        .select('user_id, nickname, avatar_icon, score_value, detail_json, updated_at')
        .eq('game_id', gameId)
        .order('score_value', { ascending })
        .limit(limit);

    if (error) {
        console.error('랭킹 순위 조회 오류:', error.message);
        return [];
    }
    return data || [];
}

async function getGameThrone(gameId) {
    if (!_sb) await initBrainArgosRecords();
    const { data, error } = await _sb
        .from('game_thrones')
        .select('*')
        .eq('game_id', gameId)
        .maybeSingle();

    if (error) {
        console.error('왕좌 조회 오류:', error.message);
        return null;
    }
    return data || null;
}

async function getAllThrones() {
    if (!_sb) await initBrainArgosRecords();
    const { data, error } = await _sb
        .from('game_thrones')
        .select('*');

    if (error) {
        console.error('전체 왕좌 조회 오류:', error.message);
        return {};
    }
    const map = {};
    (data || []).forEach((row) => {
        map[row.game_id] = row;
    });
    return map;
}

async function getMyThroneMedals() {
    if (!_sb || !_currentUser) await initBrainArgosRecords();
    if (!_currentUser) return [];
    const { data, error } = await _sb
        .from('user_throne_medals')
        .select('*')
        .eq('user_id', _currentUser.id)
        .order('first_crowned_at', { ascending: false });

    if (error) {
        console.error('영구 훈장 조회 오류:', error.message);
        return [];
    }
    return data || [];
}

window.BrainArgosRecords = {
    init: initBrainArgosRecords,
    getClient: () => _sb,
    getProfile: () => _currentProfile,
    getCachedProfile,
    saveNickname,
    getStageRecord,
    submitStageRecord,
    isInAppBrowser,
    blockIfInAppBrowser,
    getGoogleLinkStatus,
    linkGoogleAccount,
    signInWithGoogle,
    loginOrLinkGoogle,
    signOutGoogle,
    getMyArgosProgress,
    getClearedStages,
    recordStageClear,
    fetchGameChampions,
    getStageAvg,
    submitStageAvg,
    syncLocalAndCloudState,
    syncPuzzleStats,
    getDiffAvgCached,
    submitDiffAvg,
    submitRankingRecord,
    getGameRanking,
    getGameThrone,
    getAllThrones,
    getMyThroneMedals
};