require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const path = require('path');
const {
    Client,
    GatewayIntentBits,
    Partials,
    ChannelType,
    PermissionFlagsBits,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    StringSelectMenuBuilder,
    REST,
    Routes,
    SlashCommandBuilder,
    ActivityType
} = require('discord.js');
const {
    joinVoiceChannel,
    VoiceConnectionStatus,
    entersState,
    getVoiceConnection
} = require('@discordjs/voice');

// ==================== 1. KEEP-ALIVE PARA RENDER + UPTIMEROBOT ====================
const app = express();
const PORT = process.env.PORT || 3000;
app.use(express.json({ limit: '16kb' }));
const PANEL_UPDATES_CHANNEL = '📢｜updates';
const BOT_ANNOUNCEMENTS_CHANNEL = '📢｜announcements';
const PANEL_ORIGINS = new Set([
    'https://8328-i5cp9t3bkvdhux4r0hmp6-7750d021.us3.manus.computer',
    ...(process.env.PANEL_ALLOWED_ORIGINS || '').split(',').map(v => v.trim()).filter(Boolean),
    ...(process.env.NODE_ENV === 'production' ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173'])
]);
app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && !PANEL_ORIGINS.has(origin)) return res.sendStatus(403);
    if (origin && PANEL_ORIGINS.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(origin && PANEL_ORIGINS.has(origin) ? 204 : 403);
    next();
});
app.use('/assets', express.static(path.join(__dirname, 'assets')));

app.get('/', (req, res) => {
    res.status(200).send('DrakoStore Bot v3.6.1 Online 24/7');
});

app.get('/health', (req, res) => {
    const discordReady = client.isReady();
    const guildAvailable = Boolean(process.env.GUILD_ID && client.guilds.cache.has(process.env.GUILD_ID));
    const healthy = discordReady && guildAvailable;
    const shards = Array.from(client.ws.shards.values()).map(shard => ({
        id: shard.id,
        status: ['Idle', 'Connecting', 'Resuming', 'Ready'][shard.status] || `Unknown(${shard.status})`,
        pingMs: Number.isFinite(shard.ping) ? shard.ping : null
    }));
    res.status(healthy ? 200 : 503).json({
        status: healthy ? 'ok' : 'degraded',
        http: 'ok',
        discord: discordReady ? 'connected' : 'disconnected',
        guild: guildAvailable ? 'available' : 'unavailable',
        tokenConfigured: Boolean(process.env.DISCORD_TOKEN),
        gatewayShardCount: shards.length,
        shards,
        readyAt: client.readyAt?.toISOString() || null
    });
});

app.listen(PORT, () => console.log(`[HTTP] Keep-alive activo en puerto ${PORT}`));

function logSafeError(scope, error) {
    const name = error?.name || 'Error';
    const code = error?.code ? ` code=${String(error.code)}` : '';
    const message = String(error?.message || error || 'Error desconocido')
        .split('\n')[0]
        .replace(/https?:\/\/[^\s]+/gi, '[URL redactada]')
        .slice(0, 300);
    console.error(`[${scope}] ${name}${code}: ${message}`);
}

// ==================== 2. CONFIGURACION (VIA ENVIRONMENT DE RENDER) ====================
const COLOR_GREEN = 0x00E87B;
const WEB_URL = (process.env.WEB_URL || 'https://drakostore.xyz').replace(/\/$/, '');

function validUrl(value) {
    if (!value) return '';
    try {
        const url = new URL(value);
        return ['http:', 'https:'].includes(url.protocol) ? url.toString() : '';
    } catch {
        console.warn('[CONFIG] Se ignoró una URL inválida en la configuración.');
        return '';
    }
}

const ASSET_BASE_URL = (process.env.PUBLIC_ASSET_BASE_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
const bundledAssetUrl = name => ASSET_BASE_URL ? `${ASSET_BASE_URL}/assets/${name}` : '';
const BANNER_URL = validUrl(process.env.BANNER_URL) || bundledAssetUrl('welcome.jpg');
const STATUS_BANNER_URL = validUrl(process.env.STATUS_BANNER_URL) || bundledAssetUrl('status.jpg') || BANNER_URL;
const GUIDE_BANNER_URL = validUrl(process.env.GUIDE_BANNER_URL) || bundledAssetUrl('guide.jpg');
const HOW_TO_BUY_BANNER_URL = validUrl(process.env.HOW_TO_BUY_BANNER_URL) || bundledAssetUrl('how-to-buy.jpg');
const RULES_BANNER_URL = validUrl(process.env.RULES_BANNER_URL) || bundledAssetUrl('rules.jpg');
const VOICE_CHANNEL_NAME = '🟢 Soporte en línea';
const STAFF_CATEGORY_NAME = '🔒 OWNER · STAFF';

// ==================== SUPABASE LICENCIAS (KEY SYSTEM AUTOMATICO) ====================
const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://soykyouvyromdkqvkewp.supabase.co').replace(/\/$/, '');
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const DEFAULT_LOADER_URL = process.env.LOADER_URL || `${WEB_URL}/descargas`;

const GAME_PREFIXES = {
    'free-fire': 'FF',
    'cs2': 'CS2',
    'roblox': 'RBX',
    'robrun': 'RR',
    'minecraft': 'MC'
};

const GAME_LOADER_ENV = {
    'free-fire': 'LOADER_FF_URL',
    'roblox': 'LOADER_ROBLOX_URL',
    'minecraft': 'LOADER_MC_URL'
};
const ROBRUN_LOADER_URL = 'https://www.mediafire.com/file/mh2zrijl0kpo6kq/drakokernel.exe/file';
const CS2_LOADER_URL = 'https://www.mediafire.com/file/00pqv0g945ym9u0/DrakoExternal.exe/file';
const FREE_TRIAL_MIN_ACCOUNT_AGE_DAYS = 30;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

const GAME_STATUSES = {
    online: { label: 'En línea · Online', emoji: '🟢', color: 0x2ECC71 },
    maintenance: { label: 'En mantenimiento · Maintenance', emoji: '🟠', color: 0xF39C12 },
    outdated: { label: 'Desactualizado · Outdated', emoji: '🔴', color: 0xE74C3C }
};

function normalizeGameChannelName(name) {
    return name.replace(/^(?:(?:🟢|🟠|🔴)(?:�)?|�)｜/u, '');
}

function setGameChannelStatusName(name, emoji) {
    return name.replace(/^(?:(?:🟢|🟠|🔴)(?:�)?|�)(?=｜)/u, emoji);
}

const PLAN_LABELS = {
    1: '1 Día ($1.50 USD)',
    7: '7 Días ($6 USD)',
    30: '30 Días ($12 USD)',
    90: '90 Días ($25 USD)'
};

async function getLoaderUrl(gameKey, guildId) {
    if (guildId) {
        const override = await loadGameLoaderOverride(guildId, gameKey);
        if (override) return override.enabled ? override.url : null;
    }
    if (gameKey === 'robrun') return ROBRUN_LOADER_URL;
    if (gameKey === 'cs2') return CS2_LOADER_URL;
    const envName = GAME_LOADER_ENV[gameKey];
    return (envName && process.env[envName]) || DEFAULT_LOADER_URL;
}

function getLoaderDownloadComponents(gameKey, loaderUrl) {
    const buttonLabels = {
        'free-fire': 'Descargar Free Fire',
        robrun: 'Descargar ROB RUN',
        cs2: 'Descargar CS2',
        roblox: 'Descargar Roblox',
        minecraft: 'Descargar Minecraft'
    };
    const label = buttonLabels[gameKey];
    if (!label || !loaderUrl) return [];
    return [new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setLabel(label)
            .setStyle(ButtonStyle.Link)
            .setURL(loaderUrl)
    )];
}

function generateRandomKey(gameKey) {
    const prefix = GAME_PREFIXES[gameKey] || 'DS';
    const part1 = crypto.randomBytes(2).toString('hex').toUpperCase();
    const part2 = crypto.randomBytes(2).toString('hex').toUpperCase();
    const part3 = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `${prefix}-${part1}-${part2}-${part3}`;
}

async function createLicenseInSupabase({ gameKey, durationDays, discordUserId = null }) {
    if (!SUPABASE_SERVICE_ROLE_KEY) {
        throw new Error('Falta configurar SUPABASE_SERVICE_ROLE_KEY en Render (Environment).');
    }

    const key = generateRandomKey(gameKey);
    const res = await fetch(`${SUPABASE_URL}/rest/v1/licenses`, {
        method: 'POST',
        headers: {
            'apikey': SUPABASE_SERVICE_ROLE_KEY,
            'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
        },
        body: JSON.stringify({
            key,
            game: gameKey,
            duration_days: durationDays,
            status: 'active',
            discord_user_id: discordUserId
        })
    });

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Error Supabase (${res.status}): ${errText}`);
    }

    const data = await res.json();
    return Array.isArray(data) ? data[0] : { key, game: gameKey, duration_days: durationDays };
}

async function resetHwidInSupabase(key) {
    if (!SUPABASE_SERVICE_ROLE_KEY) {
        throw new Error('Falta configurar SUPABASE_SERVICE_ROLE_KEY en Render (Environment).');
    }

    const res = await fetch(`${SUPABASE_URL}/rest/v1/licenses?key=eq.${encodeURIComponent(key.trim())}`, {
        method: 'PATCH',
        headers: {
            'apikey': SUPABASE_SERVICE_ROLE_KEY,
            'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
        },
        body: JSON.stringify({ hwid: null })
    });

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Error Supabase (${res.status}): ${errText}`);
    }

    const data = await res.json();
    return Array.isArray(data) ? data[0] : null;
}

async function supabaseRequest(path, options = {}) {
    if (!SUPABASE_SERVICE_ROLE_KEY) {
        throw new Error('Falta configurar SUPABASE_SERVICE_ROLE_KEY en Render (Environment).');
    }

    const res = await fetch(`${SUPABASE_URL}${path}`, {
        ...options,
        headers: {
            apikey: SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            'Content-Type': 'application/json',
            ...(options.headers || {})
        }
    });

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Error Supabase (${res.status}): ${errText.slice(0, 300)}`);
    }

    const text = await res.text();
    return text ? JSON.parse(text) : null;
}

let expiredLicenseCleanupInProgress = false;
async function cleanupExpiredLicenses() {
    if (expiredLicenseCleanupInProgress || !SUPABASE_SERVICE_ROLE_KEY) return 0;
    expiredLicenseCleanupInProgress = true;
    let deleted = 0;
    try {
        while (true) {
            const now = encodeURIComponent(new Date().toISOString());
            const expired = await supabaseRequest(`/rest/v1/licenses?select=id&expires_at=lte.${now}&limit=100`);
            const ids = (Array.isArray(expired) ? expired : []).map(row => row.id).filter(Boolean);
            if (ids.length === 0) break;
            const idFilter = `in.(${ids.join(',')})`;
            // Preserve trial history while clearing its optional license reference.
            await supabaseRequest(`/rest/v1/trial_claims?license_id=${encodeURIComponent(idFilter)}`, {
                method: 'PATCH', body: JSON.stringify({ license_id: null })
            });
            const removed = await supabaseRequest(`/rest/v1/licenses?id=${encodeURIComponent(idFilter)}&select=id`, {
                method: 'DELETE', headers: { Prefer: 'return=representation' }
            });
            deleted += Array.isArray(removed) ? removed.length : ids.length;
            if (ids.length < 100) break;
        }
        if (deleted) console.log(`[LICENSE CLEANUP] Eliminadas ${deleted} licencias vencidas.`);
        return deleted;
    } finally {
        expiredLicenseCleanupInProgress = false;
    }
}

async function loadGameStatuses(guildId) {
    const defaults = Object.fromEntries(Object.keys(GAMES).map(gameKey => [gameKey, {
        status: 'online', note: '', updated_by: null, updated_at: null
    }]));
    const rows = await supabaseRequest(`/rest/v1/game_statuses?select=game_key,status,note,updated_by,updated_at&guild_id=eq.${encodeURIComponent(guildId)}&limit=10`);
    for (const row of Array.isArray(rows) ? rows : []) {
        if (Object.hasOwn(defaults, row.game_key) && Object.hasOwn(GAME_STATUSES, row.status)) {
            defaults[row.game_key] = row;
        }
    }
    return defaults;
}

async function saveGameStatus({ guildId, gameKey, status, note, userId }) {
    if (!Object.hasOwn(GAMES, gameKey)) throw new Error('Juego no válido.');
    if (!Object.hasOwn(GAME_STATUSES, status)) throw new Error('Estado no válido.');
    const rows = await supabaseRequest('/rest/v1/game_statuses?on_conflict=guild_id,game_key', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({
            guild_id: guildId,
            game_key: gameKey,
            status,
            note: String(note || '').trim().slice(0, 200),
            updated_by: userId,
            updated_at: new Date().toISOString()
        })
    });
    return Array.isArray(rows) ? rows[0] : rows;
}

async function loadGameLoaderOverride(guildId, gameKey) {
    const params = new URLSearchParams({
        select: 'url,enabled',
        guild_id: `eq.${guildId}`,
        game_key: `eq.${gameKey}`,
        limit: '1'
    });
    const rows = await supabaseRequest(`/rest/v1/game_loaders?${params}`);
    return Array.isArray(rows) ? rows[0] || null : null;
}

async function saveGameLoaderOverride({ guildId, gameKey, url, enabled, userId }) {
    if (!Object.hasOwn(GAMES, gameKey)) throw new Error('Juego no válido.');
    const rows = await supabaseRequest('/rest/v1/game_loaders?on_conflict=guild_id,game_key', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({
            guild_id: guildId,
            game_key: gameKey,
            url,
            enabled,
            updated_by: userId,
            updated_at: new Date().toISOString()
        })
    });
    return Array.isArray(rows) ? rows[0] : rows;
}

async function createTrialClaim(guildId, discordUserId, gameKey) {
    const rows = await supabaseRequest('/rest/v1/rpc/create_trial_claim', {
        method: 'POST',
        body: JSON.stringify({
            p_guild_id: guildId,
            p_discord_user_id: discordUserId,
            p_game_key: gameKey
        })
    });
    return Array.isArray(rows) ? rows[0] : rows;
}

async function getPendingTrialByChannel(channelId) {
    const params = new URLSearchParams({
        select: 'id,guild_id,discord_user_id,game_key,status,ticket_channel_id,evidence_url,review_message_id',
        ticket_channel_id: `eq.${channelId}`,
        status: 'eq.pending',
        limit: '1'
    });
    const rows = await supabaseRequest(`/rest/v1/trial_claims?${params}`);
    return Array.isArray(rows) ? rows[0] || null : null;
}

async function getTrialClaimByChannel(channelId) {
    const params = new URLSearchParams({
        select: 'id,guild_id,discord_user_id,game_key,status,ticket_channel_id',
        ticket_channel_id: `eq.${channelId}`,
        limit: '1'
    });
    const rows = await supabaseRequest(`/rest/v1/trial_claims?${params}`);
    return Array.isArray(rows) ? rows[0] || null : null;
}

async function getTrialClaimById(claimId) {
    const params = new URLSearchParams({
        select: 'discord_user_id,game_key,status',
        id: `eq.${claimId}`,
        limit: '1'
    });
    const rows = await supabaseRequest(`/rest/v1/trial_claims?${params}`);
    return Array.isArray(rows) ? rows[0] || null : null;
}

async function updateTrialClaim(claimId, values) {
    return supabaseRequest(`/rest/v1/trial_claims?id=eq.${encodeURIComponent(claimId)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ ...values, updated_at: new Date().toISOString() })
    });
}

async function approveTrialClaim(claimId, moderatorId) {
    const rows = await supabaseRequest('/rest/v1/rpc/approve_trial', {
        method: 'POST',
        body: JSON.stringify({ p_claim_id: claimId, p_moderator_id: moderatorId })
    });
    const result = Array.isArray(rows) ? rows[0] : rows;
    if (!result || typeof result !== 'object') {
        throw new Error('Supabase no devolvió el resultado de la aprobación.');
    }
    const key = result.license_key ?? result.key;
    if (typeof key !== 'string' || !key.trim()) {
        throw new Error('Supabase no devolvió la key de la licencia.');
    }
    return { ...result, key: key.trim() };
}

async function revokeLicenseInSupabase(key) {
    const rows = await supabaseRequest('/rest/v1/rpc/revoke_license', {
        method: 'POST',
        body: JSON.stringify({ p_key: key.trim() })
    });
    return Array.isArray(rows) ? rows[0] : rows;
}

async function extendLicenseInSupabase(key, days) {
    const rows = await supabaseRequest('/rest/v1/rpc/extend_license', {
        method: 'POST',
        body: JSON.stringify({ p_key: key.trim(), p_days: days })
    });
    return Array.isArray(rows) ? rows[0] : rows;
}

function isOwner(interaction) {
    return Boolean(
        interaction.guild?.ownerId === interaction.user.id ||
        interaction.member?.roles?.cache?.some(role => role.name === '👑 Owner')
    );
}

function isStaff(interaction) {
    return Boolean(interaction.member?.roles?.cache?.some(role =>
        ['🛡️ Staff', 'Staff'].includes(role.name)
    ));
}

function isOwnerOrStaff(interaction) {
    return isOwner(interaction) || isStaff(interaction);
}

const panelCodes = new Map();
const panelSessions = new Map();
const panelExchanges = new Map();
const panelAnnouncements = new Map();
const hashPanelSecret = value => crypto.createHash('sha256').update(value).digest('hex');

function panelMemberIsStaff(member, guild) {
    return Boolean(member && (member.id === guild.ownerId || member.roles.cache.some(role =>
        ['👑 Owner', '🛡️ Staff', 'Staff'].includes(role.name)
    )));
}

async function authorizePanel(req, res, next) {
    const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1];
    const session = bearer && panelSessions.get(hashPanelSecret(bearer));
    if (!session || session.expiresAt <= Date.now()) return res.status(401).json({ error: 'unauthorized' });
    try {
        const guild = client.guilds.cache.get(process.env.GUILD_ID);
        if (!guild || guild.id !== process.env.GUILD_ID) return res.status(503).json({ error: 'guild_unavailable' });
        const member = await guild.members.fetch(session.userId);
        if (!panelMemberIsStaff(member, guild)) {
            panelSessions.delete(hashPanelSecret(bearer));
            return res.status(403).json({ error: 'forbidden' });
        }
        req.panelUser = { id: member.id, displayName: member.displayName || member.user.username,
            role: member.id === guild.ownerId || member.roles.cache.some(r => r.name === '👑 Owner') ? 'owner' : 'staff' };
        req.panelGuild = guild;
        next();
    } catch { return res.status(401).json({ error: 'member_unavailable' }); }
}

app.post('/api/panel/auth/exchange', (req, res) => {
    const ip = req.ip;
    const now = Date.now();
    const attempts = (panelExchanges.get(ip) || []).filter(t => now - t < 300000);
    if (attempts.length >= 5) return res.status(429).json({ error: 'rate_limited' });
    attempts.push(now); panelExchanges.set(ip, attempts);
    const code = String(req.body?.code || '');
    if (!/^\d{8}$/.test(code)) return res.status(401).json({ error: 'invalid_code' });
    const digest = hashPanelSecret(code);
    const entry = panelCodes.get(digest);
    if (!entry || entry.expiresAt <= now) return res.status(401).json({ error: 'invalid_code' });
    panelCodes.delete(digest);
    const token = crypto.randomBytes(32).toString('base64url');
    panelSessions.set(hashPanelSecret(token), { userId: entry.userId, expiresAt: now + 4 * 60 * 60 * 1000 });
    res.json({ token, user: { displayName: entry.displayName, role: entry.role } });
});

app.get('/api/panel/auth/me', authorizePanel, (req, res) => res.json({ user: { displayName: req.panelUser.displayName, role: req.panelUser.role } }));
app.post('/api/panel/auth/logout', authorizePanel, (req, res) => {
    const token = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1];
    panelSessions.delete(hashPanelSecret(token)); res.sendStatus(204);
});

app.get('/api/panel/bootstrap', authorizePanel, async (req, res) => {
    try {
        const statuses = await loadGameStatuses(req.panelGuild.id);
        res.json({ games: Object.entries(GAMES).map(([id, game]) => {
            const state = statuses[id] || { status: 'online', note: '', updated_at: null };
            return { id, name: game.name, short: game.slug, type: game.type, platform: 'Windows',
                status: state.status, note: state.note || '', updatedAt: state.updated_at || null };
        }), announcementChannel: PANEL_UPDATES_CHANNEL });
    } catch (err) { console.error('[PANEL BOOTSTRAP]', err.message); res.status(503).json({ error: 'data_unavailable' }); }
});

app.get('/api/panel/activity', authorizePanel, async (req, res) => {
    try {
        const statuses = await loadGameStatuses(req.panelGuild.id);
        res.json({ activities: Object.entries(statuses).map(([gameKey, s]) => ({ gameKey, status: s.status, updatedAt: s.updated_at || null, updatedBy: s.updated_by ? 'Owner/Staff' : null })) });
    } catch (err) { console.error('[PANEL ACTIVITY]', err.message); res.status(503).json({ error: 'data_unavailable' }); }
});

app.get('/api/panel/licenses', authorizePanel, async (req, res) => {
    if (!SUPABASE_SERVICE_ROLE_KEY) return res.status(503).json({ error: 'data_unavailable' });
    const offset = Number(req.query.offset ?? 0), limit = Number(req.query.limit ?? 50);
    if (!Number.isInteger(offset) || offset < 0 || offset > 50000 || !Number.isInteger(limit) || limit < 1 || limit > 100)
        return res.status(400).json({ error: 'invalid_pagination' });
    try {
        const params = new URLSearchParams({ select: 'key,game,duration_days,status,hwid,activated_at,expires_at,created_at', order: 'created_at.desc', limit: String(limit + 1), offset: String(offset) });
        const rows = await supabaseRequest(`/rest/v1/licenses?${params}`);
        const now = Date.now();
        const licenses = (Array.isArray(rows) ? rows : []).slice(0, limit).map(row => {
            const key = String(row.key || '');
            const expiry = row.expires_at ? new Date(row.expires_at).getTime() : null;
            const status = row.status === 'active' && expiry !== null && expiry <= now ? 'expired' : row.status;
            return { reference: `••••${key.slice(-4)}`, game: row.game, durationDays: row.duration_days,
                status, hasPc: Boolean(row.hwid), activatedAt: row.activated_at || null, expiresAt: row.expires_at || null,
                remainingSeconds: expiry === null ? null : Math.max(0, Math.floor((expiry - now) / 1000)) };
        });
        res.json({ licenses, hasMore: rows.length > limit, asOf: new Date(now).toISOString() });
    } catch (err) { console.error('[PANEL LICENSES]', err.message); res.status(503).json({ error: 'data_unavailable' }); }
});

async function sendMaintenanceAnnouncement(guild, gameKey, note = '', channelName = BOT_ANNOUNCEMENTS_CHANNEL) {
    const game = GAMES[gameKey];
    if (!game) throw new Error('Juego no válido.');
    await guild.channels.fetch();
    const channelNames = channelName === PANEL_UPDATES_CHANNEL ? [PANEL_UPDATES_CHANNEL, 'updates'] : [channelName];
    const channel = guild.channels.cache.find(ch => ch.type === ChannelType.GuildText && channelNames.includes(ch.name));
    if (!channel) throw new Error(`No se encontró el canal de destino ${channelName}.`);
    const safeNote = String(note || '').trim().slice(0, 200).replace(/@/g, '@\u200b');
    await channel.send({ content: `@everyone ⚠️ **${game.name} está en mantenimiento hasta nuevo aviso.**${safeNote ? `\n${safeNote}` : ''}`, allowedMentions: { parse: ['everyone'] } });
}

async function sendGameStatusUpdate(guild, gameKey, status, note = '') {
    const game = GAMES[gameKey];
    if (!game) throw new Error('Juego no válido.');
    await guild.channels.fetch();
    const channelNames = ['🚀｜updates', '📢｜updates', 'updates'];
    const channel = guild.channels.cache.find(ch => ch.type === ChannelType.GuildText && channelNames.includes(ch.name));
    if (!channel) throw new Error('No se encontró el canal de actualizaciones.');
    const safeNote = String(note || '').trim().slice(0, 200).replace(/@/g, '@\u200b');
    const details = safeNote ? `\n${safeNote}` : '';
    let message;
    let color;
    if (status === 'maintenance') {
        message = `⚠️ **${game.name} está en mantenimiento hasta nuevo aviso.** DrakoStore puede no estar disponible mientras trabajamos en el servicio.${details}\n\nEN: ⚠️ **${game.name} is under maintenance until further notice.** DrakoStore may be unavailable while we work on the service.${details}`;
        color = GAME_STATUSES.maintenance.color;
    } else if (status === 'outdated') {
        message = `⚠️ **${game.name} se actualizó.** DrakoStore puede no funcionar hasta que publiquemos una actualización. Avisaremos aquí cuando esté listo.${details}\n\nEN: ⚠️ **${game.name} got an update.** DrakoStore may not work until we release an update. We'll let you know here when it's ready.${details}`;
        color = GAME_STATUSES.outdated.color;
    } else {
        message = `✅ **${game.name} ya está disponible.** DrakoStore está actualizado y listo para usar.${details}\n\nEN: ✅ **${game.name} is available again.** DrakoStore is up to date and ready to use.${details}`;
        color = GAME_STATUSES.online.color;
    }
    const embed = new EmbedBuilder()
        .setDescription(message)
        .setColor(color)
        .setFooter({ text: 'DrakoStore • by Drako' })
        .setTimestamp();
    await channel.send({ embeds: [embed] });
}

const gameStatusQueues = new Map();
const pendingMaintenanceAnnouncements = new Set();
async function withGameStatusLock(key, operation) {
    const previous = gameStatusQueues.get(key) || Promise.resolve();
    let release;
    const current = new Promise(resolve => { release = resolve; });
    const tail = previous.then(() => current);
    gameStatusQueues.set(key, tail);
    await previous;
    try { return await operation(); }
    finally {
        release();
        if (gameStatusQueues.get(key) === tail) gameStatusQueues.delete(key);
    }
}

async function updateGameStatus(guild, { gameKey, status, note, userId, announcementChannel = BOT_ANNOUNCEMENTS_CHANNEL }) {
    const lockKey = `${guild.id}:${gameKey}`;
    return withGameStatusLock(lockKey, async () => {
        const statuses = await loadGameStatuses(guild.id);
        const previous = statuses[gameKey]?.status || 'online';
        const saved = await saveGameStatus({ guildId: guild.id, gameKey, status, note, userId });
        statuses[gameKey] = saved || { status, note: String(note || '').trim().slice(0, 200), updated_by: userId, updated_at: new Date().toISOString() };
        if (status === 'maintenance' && previous !== 'maintenance') pendingMaintenanceAnnouncements.add(lockKey);
        if (status !== 'maintenance') pendingMaintenanceAnnouncements.delete(lockKey);
        await refreshStatusPanels(guild, statuses, gameKey);
        if (status !== previous) {
            await sendGameStatusUpdate(guild, gameKey, status, note).catch(err => {
                console.error('[GAME STATUS UPDATE ANNOUNCEMENT]', err.message);
            });
        }
        if (status === 'maintenance' && pendingMaintenanceAnnouncements.has(lockKey)) {
            await sendMaintenanceAnnouncement(guild, gameKey, '', announcementChannel);
            pendingMaintenanceAnnouncements.delete(lockKey);
        }
        return { statuses, previous };
    });
}

app.post('/api/panel/status', authorizePanel, async (req, res) => {
    const { gameKey, status } = req.body || {};
    const note = typeof req.body?.note === 'string' ? req.body.note : '';
    if (!Object.hasOwn(GAMES, gameKey) || !Object.hasOwn(GAME_STATUSES, status) || note.length > 200)
        return res.status(400).json({ error: 'invalid_status' });
    try {
        await updateGameStatus(req.panelGuild, { gameKey, status, note, userId: req.panelUser.id, announcementChannel: PANEL_UPDATES_CHANNEL });
        res.json({ ok: true });
    } catch (err) { console.error('[PANEL STATUS]', err.message); res.status(503).json({ error: 'update_failed' }); }
});

app.post('/api/panel/maintenance-announcement', authorizePanel, async (req, res) => {
    const { gameKey, requestId } = req.body || {};
    const note = typeof req.body?.note === 'string' ? req.body.note : '';
    if (!Object.hasOwn(GAMES, gameKey) || note.length > 200 || typeof requestId !== 'string' || requestId.length < 1 || requestId.length > 100)
        return res.status(400).json({ error: 'invalid_request' });
    const requestKey = `${req.panelGuild.id}:${requestId}`;
    const existing = panelAnnouncements.get(requestKey);
    if (existing) {
        try { if (existing.promise) await existing.promise; return res.json({ ok: true, duplicate: true }); }
        catch (err) { return res.status(err.code === 'not_in_maintenance' ? 409 : 503).json({ error: err.code || 'announcement_failed' }); }
    }
    const sendPromise = (async () => {
        const statuses = await loadGameStatuses(req.panelGuild.id);
        if ((statuses[gameKey]?.status || 'online') !== 'maintenance') {
            const err = new Error('not_in_maintenance'); err.code = 'not_in_maintenance'; throw err;
        }
        await sendMaintenanceAnnouncement(req.panelGuild, gameKey, note, PANEL_UPDATES_CHANNEL);
    })();
    panelAnnouncements.set(requestKey, { promise: sendPromise });
    try {
        await sendPromise;
        panelAnnouncements.set(requestKey, Date.now());
        res.json({ ok: true });
    } catch (err) {
        panelAnnouncements.delete(requestKey);
        if (err.code === 'not_in_maintenance') return res.status(409).json({ error: 'not_in_maintenance' });
        console.error('[PANEL ANNOUNCEMENT]', err.message); res.status(503).json({ error: 'announcement_failed' });
    }
});

function isStaffOpsChannel(interaction) {
    return interaction.channel?.parent?.name === STAFF_CATEGORY_NAME;
}

// Jerarquia de roles en la barra derecha (de arriba hacia abajo)
// hoist: true = seccion separada | hoist: false = aparece en "En linea" (usuarios no clientes)
const ROLE_CONFIGS = [
    {
        key: 'owner',
        name: '👑 Owner',
        legacyNames: ['Owner'],
        color: 0xFF0000,
        hoist: true,
        mentionable: false,
        permissions: [PermissionFlagsBits.Administrator]
    },
    {
        key: 'staff',
        name: '🛡️ Staff',
        legacyNames: ['Staff'],
        color: 0x9B59B6,
        hoist: true,
        mentionable: false
    },
    {
        key: 'creator',
        name: '🎥 Creator',
        legacyNames: ['Creator', 'Creador', '🎬 Creator'],
        color: 0xF39C12,
        hoist: true,
        mentionable: false
    },
    {
        key: 'partner',
        name: '🤝 Partner',
        legacyNames: ['Partner', 'Patner'],
        color: 0x00D4FF,
        hoist: true,
        mentionable: false
    },
    {
        key: 'bots',
        name: '🤖 Bots',
        legacyNames: ['Bots', 'Bot'],
        color: 0x3498DB,
        hoist: true,
        mentionable: false
    },
    {
        key: 'clientes',
        name: '💎 Clientes',
        legacyNames: ['Clientes', 'Cliente VIP', 'Cliente'],
        color: 0x00FFFF,
        hoist: true,
        mentionable: false
    },
    {
        key: 'miembro',
        name: 'Miembro',
        legacyNames: [],
        color: 0x111111,
        hoist: false,
        mentionable: false
    }
];

const GAMES = {
    'free-fire': {
        name: 'Free Fire',
        slug: 'free-fire',
        type: 'External',
        channelName: '🟢｜free-fire',
        topic: 'DrakoStore · Free Fire External (Windows / Emulador) · Precios y compra',
        tagline: 'DEDICADO A JUGADORES DE EMULADOR EN WINDOWS',
        desc: 'Suite External optimizada para **MSI App Player y BlueStacks 5** en Windows. Precisión suave, cero caídas de FPS y modo StreamProof.',
        bannerEnv: 'IMG_FF_BANNER',
        menuEnv: 'IMG_FF_MENU',
        shortFeatures: [
            '🎯 **Aimbot** — Legit o Competitivo, selección de hueso (cabeza, cuello, pecho), FOV visible y suavizado.',
            '👁️ **ESP Completo** — Cajas 2D/3D, esqueleto, vida, distancia y alerta de enemigos cercanos.',
            '🛡️ **StreamProof** — Oculto ante OBS, Discord y capturas de pantalla.'
        ],
        fullFeatures: [
            '• Aimbot configurable por hueso con suavizado humano (Smooth)',
            '• Control de retroceso (No Recoil) y FOV personalizable',
            '• ESP de jugadores (Cajas, Skeleton, Vida, Arma, Distancia)',
            '• ESP de botín y cajas de suministro',
            '• Bypass optimizado para MSI App Player y BlueStacks 5 (Windows)',
            '• Modo StreamProof (invisible en OBS y transmisiones)',
            '• Guardado de perfiles Legit / Competitivo'
        ]
    },
    'cs2': {
        name: 'Counter-Strike 2',
        slug: 'cs2',
        type: 'External',
        channelName: '🟢｜cs2',
        topic: 'DrakoStore · Counter-Strike 2 External (Windows) · Precios y compra',
        tagline: 'PRECISIÓN EXTERNAL PARA PREMIER Y MATCHMAKING',
        desc: 'Arquitectura **External** diseñada para rendimiento fluido en Windows 10/11. Aimbot Legit, RCS automático y visuales nítidos sin pérdida de FPS.',
        bannerEnv: 'IMG_CS2_BANNER',
        menuEnv: 'IMG_CS2_MENU',
        shortFeatures: [
            '🎯 **Aimbot Legit** — Configuración por arma, curvas suaves, verificación de visibilidad y RCS automático.',
            '🔫 **Triggerbot** — Disparo automático con tecla y retardo humano en milisegundos.',
            '👁️ **ESP & Radar** — Cajas, esqueleto, vida, chaleco, armas, temporizador C4 y lista de espectadores.'
        ],
        fullFeatures: [
            '• Aimbot External por arma con suavizado natural',
            '• RCS (Recoil Control System) en ejes X e Y',
            '• Triggerbot con delay configurable',
            '• Box ESP, Skeleton, barra de salud y armadura',
            '• Temporizador de bomba C4 y armas en suelo',
            '• Radar 2D en pantalla y lista de espectadores',
            '• Configs guardables en 1 clic + modo StreamProof'
        ]
    },
    'roblox': {
        name: 'Roblox',
        slug: 'roblox',
        type: 'External',
        channelName: '🟢｜roblox',
        topic: 'DrakoStore · Roblox External (Windows) · Precios y compra',
        tagline: 'MOTOR EXTERNAL LUAU DE ALTA ESTABILIDAD',
        desc: 'Motor **External** para Windows con alta compatibilidad UNC, sin key systems molestos ni anuncios, y con Script Hub listo para usar.',
        bannerEnv: 'IMG_ROBLOX_BANNER',
        menuEnv: 'IMG_ROBLOX_MENU',
        shortFeatures: [
            '⚡ **Motor External** — Alta compatibilidad UNC, ejecución instantánea y soporte multi-pestaña.',
            '👁️ **Hub Integrado** — ESP universal, Aimbot para shooters, Speed, Fly y Noclip.',
            '🛡️ **Sin Key System** — Acceso directo con tu licencia, tecla de pánico y desbloqueador de FPS.'
        ],
        fullFeatures: [
            '• Alta compatibilidad UNC para scripts complejos en Luau',
            '• Ejecución External rápida con bajo uso de CPU',
            '• Editor con pestañas múltiples y Auto-Execute',
            '• Script Hub verificado para los juegos más populares',
            '• ESP universal, Aimbot y cámara libre',
            '• Sin acortadores ni publicidad externa',
            '• Tecla de pánico para ocultar el menú al instante'
        ]
    },
    'robrun': {
        name: 'ROB RUN',
        slug: 'robrun',
        type: 'Kernel',
        channelName: '🟢｜robrun',
        topic: 'DrakoStore · ROB RUN Kernel (Windows) · Precios y compra',
        tagline: 'DEDICADO A JUGADORES QUE BUSCAN MÁXIMA SEGURIDAD',
        desc: 'Suite **100% Nivel Kernel (Ring 0)** para ROB RUN en Windows. Lectura directa desde driver propio, visuales limpios y puntería precisa.',
        bannerEnv: 'IMG_ROBRUN_BANNER',
        menuEnv: 'IMG_ROBRUN_MENU',
        shortFeatures: [
            '🎯 **Aimbot Kernel** — Puntería silenciosa o suave, FOV visible y selección de zona objetivo.',
            '👁️ **ESP Total** — Jugadores, distancia, vida, equipamiento y ubicación de botín.',
            '⚡ **Driver Ring 0** — Carga limpia desde el loader sin sacrificar tus FPS.'
        ],
        fullFeatures: [
            '• Arquitectura Kernel (Ring 0) para Windows 10 y 11',
            '• Aimbot preciso con ajuste de FOV y suavizado',
            '• Reducción de dispersión y estabilidad al apuntar',
            '• ESP de jugadores con cajas, distancia y vida',
            '• ESP de loot y puntos clave del mapa',
            '• Guardado instantáneo de configuraciones',
            '• Compatible con pantalla completa y ventana sin bordes'
        ]
    },
    'minecraft': {
        name: 'Minecraft Java',
        slug: 'minecraft',
        type: 'Kernel',
        channelName: '🟢｜minecraft',
        topic: 'DrakoStore · Minecraft Java Kernel (Windows) · Precios y compra',
        tagline: 'GHOST CLIENT KERNEL PARA PVP COMPETITIVO',
        desc: 'Cliente fantasma a **Nivel Kernel (Ring 0)** diseñado para servidores PvP en Windows. Módulos legítimos indetectables y limpieza total.',
        bannerEnv: 'IMG_MC_BANNER',
        menuEnv: 'IMG_MC_MENU',
        shortFeatures: [
            '🎯 **Combate PvP** — AutoClicker aleatorizado, AimAssist suave, Reach y Velocity legítimos.',
            '👁️ **Visuales & Mundo** — NameTags con armadura, ChestESP, PlayerESP y trayectorias.',
            '🛡️ **Sigilo Kernel** — FastBridge inteligente y botón Self-Destruct en 1 clic.'
        ],
        fullFeatures: [
            '• Ejecución a nivel Kernel para máxima discreción en PvP',
            '• AutoClicker con patrones de aleatorización realistas',
            '• AimAssist suave y TriggerBot con cooldown',
            '• Reach y Velocity ajustables al milímetro',
            '• NameTags (armadura, corazones, encantamientos) y ChestESP',
            '• FastBridge / Eagle inteligente',
            '• Self-Destruct: limpia rastros de memoria en 1 clic'
        ]
    }
};

// Las keys se generan automaticamente en Supabase (tabla licenses)

const spamTracker = new Map();

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildVoiceStates
    ],
    partials: [Partials.Channel]
});
client.rest.on('rateLimited', info => {
    const scope = ['global', 'shared', 'user'].includes(info?.scope) ? info.scope : 'unknown';
    const retryAfterMs = Number.isFinite(info?.retryAfter) ? Math.max(0, Math.round(info.retryAfter)) : -1;
    const global = Boolean(info?.global);
    console.warn(`[DISCORD REST RATE LIMIT] scope=${scope} global=${global} retryAfterMs=${retryAfterMs}`);
});
const originalDiscordMakeRequest = client.rest.options.makeRequest.bind(client.rest);
client.rest.options.makeRequest = async (url, init) => {
    let isGatewayBotRequest = false;
    try {
        isGatewayBotRequest = new URL(url).pathname === '/api/v10/gateway/bot';
    } catch {}

    const startedAt = Date.now();
    if (isGatewayBotRequest) console.log('[DISCORD REST] gateway/bot request started');
    try {
        const response = await originalDiscordMakeRequest(url, init);
        if (isGatewayBotRequest) {
            const rawRetryAfter = response.headers?.get?.('retry-after') || '';
            const retryAfterSec = /^\d+(?:\.\d+)?$/.test(rawRetryAfter) ? String(Number(rawRetryAfter)) : 'none';
            const rawScope = response.headers?.get?.('x-ratelimit-scope') || '';
            const scope = ['global', 'shared', 'user'].includes(rawScope) ? rawScope : 'unknown';
            console.log(`[DISCORD REST] gateway/bot status=${response.status} scope=${scope} retryAfterSec=${retryAfterSec} durationMs=${Date.now() - startedAt}`);
        }
        return response;
    } catch (error) {
        if (isGatewayBotRequest) {
            const rawName = String(error?.name || 'Error');
            const rawCode = String(error?.cause?.code || error?.code || 'unknown');
            const name = /^[A-Za-z0-9_]{1,40}$/.test(rawName) ? rawName : 'Error';
            const code = /^[A-Za-z0-9_-]{1,50}$/.test(rawCode) ? rawCode : 'unknown';
            console.error(`[DISCORD REST REQUEST FAILED] gateway/bot name=${name} code=${code} durationMs=${Date.now() - startedAt}`);
        }
        throw error;
    }
};

// ==================== 3. CONEXION 24/7 AL CANAL DE VOZ ====================
function connectToSupportVoice(guild) {
    if (!guild) return;
    const voiceChannel = guild.channels.cache.find(
        c => c.type === ChannelType.GuildVoice && c.name === VOICE_CHANNEL_NAME
    );
    if (!voiceChannel) return;

    const existing = getVoiceConnection(guild.id);
    if (existing && existing.joinConfig.channelId === voiceChannel.id) return;

    try {
        const connection = joinVoiceChannel({
            channelId: voiceChannel.id,
            guildId: guild.id,
            adapterCreator: guild.voiceAdapterCreator,
            selfDeaf: true,
            selfMute: true
        });

        console.log(`[VOICE] Conectado 24/7 en "${voiceChannel.name}"`);

        connection.on(VoiceConnectionStatus.Disconnected, async () => {
            try {
                await Promise.race([
                    entersState(connection, VoiceConnectionStatus.Signalling, 5000),
                    entersState(connection, VoiceConnectionStatus.Connecting, 5000)
                ]);
            } catch {
                try { connection.destroy(); } catch {}
                setTimeout(() => connectToSupportVoice(guild), 5000);
            }
        });
    } catch (err) {
        console.error('[VOICE ERROR]', err.message);
    }
}

// ==================== 4. SLASH COMMANDS ====================
const commands = [
    new SlashCommandBuilder()
        .setName('panel-login')
        .setDescription('Genera un código de acceso temporal para el panel web'),

    new SlashCommandBuilder()
        .setName('setup')
        .setDescription('Crea o verifica todos los canales, roles y paneles sin duplicar nada')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    new SlashCommandBuilder()
        .setName('update')
        .setDescription('Actualiza los embeds, imagenes y permisos de todos los canales ya creados'),

    new SlashCommandBuilder()
        .setName('setstatus')
        .setDescription('Cambia el estado público de un juego')
        .addStringOption(opt =>
            opt.setName('juego')
                .setDescription('Juego que quieres actualizar')
                .setRequired(true)
                .addChoices(
                    { name: 'Free Fire', value: 'free-fire' },
                    { name: 'Counter-Strike 2', value: 'cs2' },
                    { name: 'Roblox', value: 'roblox' },
                    { name: 'ROB RUN', value: 'robrun' },
                    { name: 'Minecraft Java', value: 'minecraft' }
                )
        )
        .addStringOption(opt =>
            opt.setName('estado')
                .setDescription('Estado visible para los clientes')
                .setRequired(true)
                .addChoices(
                    { name: 'En línea · verde', value: 'online' },
                    { name: 'En mantenimiento · naranja', value: 'maintenance' },
                    { name: 'Desactualizado · rojo', value: 'outdated' }
                )
        )
        .addStringOption(opt =>
            opt.setName('nota')
                .setDescription('Nota opcional para clientes (máximo 200 caracteres)')
                .setMaxLength(200)
                .setRequired(false)
        ),

    new SlashCommandBuilder()
        .setName('setloader')
        .setDescription('Configura o desactiva el enlace de descarga de un juego (solo Owner)')
        .addStringOption(opt =>
            opt.setName('juego')
                .setDescription('Juego cuyo loader quieres configurar')
                .setRequired(true)
                .addChoices(
                    { name: 'Free Fire', value: 'free-fire' },
                    { name: 'Counter-Strike 2', value: 'cs2' },
                    { name: 'Roblox', value: 'roblox' },
                    { name: 'ROB RUN', value: 'robrun' },
                    { name: 'Minecraft Java', value: 'minecraft' }
                )
        )
        .addStringOption(opt =>
            opt.setName('enlace')
                .setDescription('Enlace HTTPS del archivo, o escribe off para desactivarlo')
                .setMinLength(3)
                .setMaxLength(500)
                .setRequired(true)
        ),

    new SlashCommandBuilder()
        .setName('generarprueba')
        .setDescription('Emite o reenvía la prueba gratis de 1 día al autor de este ticket')
        .addStringOption(opt =>
            opt.setName('juego')
                .setDescription('Juego (opcional si este ticket ya identifica el juego)')
                .setRequired(false)
                .addChoices(
                    { name: 'Free Fire', value: 'free-fire' },
                    { name: 'Counter-Strike 2', value: 'cs2' },
                    { name: 'Roblox', value: 'roblox' },
                    { name: 'ROB RUN', value: 'robrun' },
                    { name: 'Minecraft Java', value: 'minecraft' }
                )
        ),

    new SlashCommandBuilder()
        .setName('genkey')
        .setDescription('Genera una key en Supabase segun juego y plan y la entrega con el link del loader')
        .addStringOption(opt =>
            opt.setName('juego')
                .setDescription('Juego para el que sirve la key')
                .setRequired(true)
                .addChoices(
                    { name: 'Free Fire (External)', value: 'free-fire' },
                    { name: 'Counter-Strike 2 (External)', value: 'cs2' },
                    { name: 'Roblox (External)', value: 'roblox' },
                    { name: 'ROB RUN (Kernel)', value: 'robrun' },
                    { name: 'Minecraft Java (Kernel)', value: 'minecraft' }
                )
        )
        .addIntegerOption(opt =>
            opt.setName('plan')
                .setDescription('Duracion de la licencia')
                .setRequired(true)
                .addChoices(
                    { name: '1 Día ($1.50 USD)', value: 1 },
                    { name: '7 Días ($6 USD)', value: 7 },
                    { name: '30 Días ($12 USD)', value: 30 },
                    { name: '90 Días ($25 USD)', value: 90 }
                )
        )
        .addUserOption(opt =>
            opt.setName('cliente')
                .setDescription('Cliente al que se entrega (opcional, le asigna rol Clientes)')
                .setRequired(false)
        ),

    new SlashCommandBuilder()
        .setName('genkeyticket')
        .setDescription('Genera una licencia para quien abrió este ticket y le da acceso de cliente')
        .addStringOption(opt =>
            opt.setName('juego')
                .setDescription('Juego para la licencia')
                .setRequired(true)
                .addChoices(
                    { name: 'Free Fire (External)', value: 'free-fire' },
                    { name: 'Counter-Strike 2 (External)', value: 'cs2' },
                    { name: 'Roblox (External)', value: 'roblox' },
                    { name: 'ROB RUN (Kernel)', value: 'robrun' },
                    { name: 'Minecraft Java (Kernel)', value: 'minecraft' }
                )
        )
        .addIntegerOption(opt =>
            opt.setName('plan')
                .setDescription('Duración de la licencia')
                .setRequired(true)
                .addChoices(
                    { name: '1 Día ($1.50 USD)', value: 1 },
                    { name: '7 Días ($6 USD)', value: 7 },
                    { name: '30 Días ($12 USD)', value: 30 },
                    { name: '90 Días ($25 USD)', value: 90 }
                )
        ),

    new SlashCommandBuilder()
        .setName('genkeycliente')
        .setDescription('Genera una licencia para un cliente y le habilita el chat privado')
        .addUserOption(opt =>
            opt.setName('cliente')
                .setDescription('Cliente al que se entregará la licencia')
                .setRequired(true)
        )
        .addStringOption(opt =>
            opt.setName('juego')
                .setDescription('Juego para la licencia')
                .setRequired(true)
                .addChoices(
                    { name: 'Free Fire (External)', value: 'free-fire' },
                    { name: 'Counter-Strike 2 (External)', value: 'cs2' },
                    { name: 'Roblox (External)', value: 'roblox' },
                    { name: 'ROB RUN (Kernel)', value: 'robrun' },
                    { name: 'Minecraft Java (Kernel)', value: 'minecraft' }
                )
        )
        .addIntegerOption(opt =>
            opt.setName('plan')
                .setDescription('Duración de la licencia')
                .setRequired(true)
                .addChoices(
                    { name: '1 Día ($1.50 USD)', value: 1 },
                    { name: '7 Días ($6 USD)', value: 7 },
                    { name: '30 Días ($12 USD)', value: 30 },
                    { name: '90 Días ($25 USD)', value: 90 }
                )
        ),

    new SlashCommandBuilder()
        .setName('resethwid')
        .setDescription('Resetea el HWID de una key en Supabase para que el cliente pueda usarla en otra PC')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addStringOption(opt =>
            opt.setName('key')
                .setDescription('Key exacta a resetear (ej: CS2-A1B2-C3D4-E5F6)')
                .setRequired(true)
        ),

    new SlashCommandBuilder()
        .setName('revoke')
        .setDescription('Revoca una licencia y bloquea su uso inmediatamente')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addStringOption(opt =>
            opt.setName('key')
                .setDescription('Key exacta a revocar')
                .setRequired(true)
        ),

    new SlashCommandBuilder()
        .setName('adddays')
        .setDescription('Añade días a una licencia existente')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addStringOption(opt =>
            opt.setName('key')
                .setDescription('Key exacta a ampliar')
                .setRequired(true)
        )
        .addIntegerOption(opt =>
            opt.setName('dias')
                .setDescription('Cantidad de días a añadir (1-3650)')
                .setMinValue(1)
                .setMaxValue(3650)
                .setRequired(true)
        ),
    new SlashCommandBuilder()
        .setName('dar-admin')
        .setDescription('Da Administrador únicamente a ray23235611 (solo Owner/Staff)')
        .addUserOption(opt =>
            opt.setName('usuario')
                .setDescription('Debe ser el usuario exacto ray23235611')
                .setRequired(true)
        ),
    new SlashCommandBuilder()
        .setName('ban')
        .setDescription('Banea a un miembro del servidor para ayudar a moderar raids')
        .addUserOption(opt =>
            opt.setName('usuario')
                .setDescription('Miembro que quieres banear')
                .setRequired(true)
        )
        .addStringOption(opt =>
            opt.setName('motivo')
                .setDescription('Motivo del baneo (opcional)')
                .setMaxLength(300)
                .setRequired(false)
        ),
    new SlashCommandBuilder()
        .setName('darrol')
        .setDescription('Asigna un rol a un miembro (Owner/Staff)')
        .addUserOption(opt => opt.setName('usuario').setDescription('Miembro que recibirá el rol').setRequired(true))
        .addRoleOption(opt => opt.setName('rol').setDescription('Rol que quieres asignar').setRequired(true)),
    new SlashCommandBuilder()
        .setName('quitarrol')
        .setDescription('Quita un rol a un miembro (Owner/Staff)')
        .addUserOption(opt => opt.setName('usuario').setDescription('Miembro al que se le quitará el rol').setRequired(true))
        .addRoleOption(opt => opt.setName('rol').setDescription('Rol que quieres quitar').setRequired(true))
].map(c => c.toJSON());

client.once('clientReady', async () => {
    console.log(`[BOT] Conectado como ${client.user.tag}`);
    cleanupExpiredLicenses().catch(err => console.error('[LICENSE CLEANUP ERROR]', err.message));
    const licenseCleanupTimer = setInterval(() => {
        cleanupExpiredLicenses().catch(err => console.error('[LICENSE CLEANUP ERROR]', err.message));
    }, 60 * 60 * 1000);
    licenseCleanupTimer.unref?.();
    client.user.setPresence({
        activities: [{ name: 'drakostore.xyz | 1 Día Gratis', type: ActivityType.Watching }],
        status: 'online'
    });

    if (process.env.CLIENT_ID && process.env.GUILD_ID) {
        const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
        try {
            await rest.put(
                Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
                { body: commands }
            );
            console.log('[BOT] Slash commands registrados (/setup, /update, /setstatus, /setloader, /generarprueba, /genkey, /genkeyticket, /genkeycliente, /darrol, /quitarrol, /resethwid, /revoke, /adddays).');
        } catch (err) {
            console.error('[ERROR] Registrando comandos:', err);
        }

        const guild = client.guilds.cache.get(process.env.GUILD_ID);
        if (guild) {
            try {
                const summary = await syncServer(guild);
                console.log(`[SYNC] Inicio aplicado: ${summary.created} canales nuevos, ${summary.updated} canales verificados, ${summary.duplicatesRemoved || 0} duplicados de tienda eliminados, ${summary.rolesCreated} roles nuevos.`);
            } catch (err) {
                console.error('[SYNC ERROR] Sincronización al inicio falló:', err);
            }
            connectToSupportVoice(guild);
            setInterval(() => connectToSupportVoice(guild), 120000);
        }
    }
});

// ==================== 5. BIENVENIDA AUTOMATICA Y AUTO-ROLES ====================
client.on('guildMemberAdd', async (member) => {
    if (member.user.bot) {
        const botRole = member.guild.roles.cache.find(r => r.name === '🤖 Bots');
        if (botRole && botRole.editable) {
            await member.roles.add(botRole).catch(() => {});
        }
        return;
    }

    const memberRole = member.guild.roles.cache.find(r => r.name === 'Miembro');
    if (memberRole && memberRole.editable) {
        await member.roles.add(memberRole).catch(() => {});
    }

    const ch = member.guild.channels.cache.find(c => c.name.includes('welcome'));
    if (!ch) return;

    const embed = new EmbedBuilder()
        .setColor(COLOR_GREEN)
        .setTitle(`Bienvenido a DrakoStore, ${member.user.username}`)
        .setDescription(
            `Herramientas **External y Kernel para Windows** desde **$1.50 USD**.\n\n` +
            `• Revisa el estado en vivo y los juegos disponibles.\n` +
            `• Reclama **1 día gratis** en soporte subiendo tu captura.\n` +
            `• Web oficial: ${WEB_URL}`
        )
        .setThumbnail(member.user.displayAvatarURL())
        .setFooter({ text: 'DrakoStore • Soporte en línea 24/7' })
        .setTimestamp();

    if (BANNER_URL) embed.setImage(BANNER_URL);
    ch.send({ content: `${member}`, embeds: [embed] }).catch(() => {});
});

// ==================== 6. AUTO-MODERACION + CAPTURAS DE PRUEBA GRATIS ====================
client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.guild) return;

    const isAdmin = message.member.permissions.has(PermissionFlagsBits.ManageMessages);

    // A) Detectar captura dentro de un ticket de 1 Dia Gratis
    const trialClaim = message.attachments.size > 0 ? await getPendingTrialByChannel(message.channel.id).catch(err => {
        console.error('[TRIAL LOOKUP ERROR]', err.message);
        return null;
    }) : null;
    if (trialClaim && message.attachments.size > 0) {
        const attachment = message.attachments.find(a => a.contentType?.startsWith('image/'));
        if (attachment) {
            if (trialClaim.evidence_url) {
                await message.reply('Ya recibimos una captura para este ticket. El staff está revisando la primera enviada.');
                return;
            }

            const reviewCh = message.guild.channels.cache.find(c => c.name === 'staff-aprobaciones');
            if (reviewCh) {
                const game = GAMES[trialClaim.game_key];
                const reviewEmbed = new EmbedBuilder()
                    .setColor(COLOR_GREEN)
                    .setTitle('Nueva captura para 1 Día Gratis')
                    .addFields(
                        { name: 'Usuario', value: `<@${trialClaim.discord_user_id}> (\`${message.author.tag}\`)`, inline: true },
                        { name: 'Juego', value: `${game.name} (${game.type})`, inline: true },
                        { name: 'Solicitud', value: `\`${trialClaim.id}\``, inline: false }
                    )
                    .setImage(attachment.url)
                    .setTimestamp();

                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`approve_trial_${trialClaim.id}_${message.channel.id}`)
                        .setLabel('Aprobar y Enviar Key')
                        .setStyle(ButtonStyle.Success),
                    new ButtonBuilder()
                        .setCustomId(`reject_trial_${trialClaim.id}_${message.channel.id}`)
                        .setLabel('Rechazar')
                        .setStyle(ButtonStyle.Danger)
                );

                const reviewMessage = await reviewCh.send({ embeds: [reviewEmbed], components: [row] });
                await updateTrialClaim(trialClaim.id, {
                    evidence_url: attachment.url,
                    review_message_id: reviewMessage.id
                });
                await message.reply('Captura recibida. El staff la está revisando; al aprobarse te enviaré tu key de 24 horas por mensaje privado.');
            }
        }
        return;
    }

    if (isAdmin) return;

    // B) Anti-links / Anti-invitaciones
    const linkRegex = /(https?:\/\/|discord\.gg\/|discord\.com\/invite\/)/i;
    if (linkRegex.test(message.content)) {
        await message.delete().catch(() => {});
        const warn = await message.channel.send(`${message.author}, no está permitido enviar enlaces en el servidor.`);
        setTimeout(() => warn.delete().catch(() => {}), 5000);
        return;
    }

    // C) Anti-spam (5 mensajes en menos de 4 segundos)
    const now = Date.now();
    const timestamps = (spamTracker.get(message.author.id) || []).filter(t => now - t < 4000);
    timestamps.push(now);
    spamTracker.set(message.author.id, timestamps);

    if (timestamps.length >= 5) {
        spamTracker.set(message.author.id, []);
        await message.delete().catch(() => {});
        await message.member.timeout(60 * 1000, 'AutoMod: Spam detectado').catch(() => {});
        const warn = await message.channel.send(`${message.author} fue silenciado 1 minuto por spam.`);
        setTimeout(() => warn.delete().catch(() => {}), 5000);
    }
});

// ==================== 7. HELPERS PARA CREAR TICKETS ====================
async function ensureGameOnlineForInteraction(interaction, gameKey) {
    let gameStatuses;
    try {
        gameStatuses = await loadGameStatuses(interaction.guildId);
    } catch (err) {
        console.error('[GAME STATUS CHECK ERROR]', err.message);
        await interaction.editReply('❌ No se pudo comprobar el estado del juego. Inténtalo de nuevo en unos segundos.');
        return false;
    }
    const state = gameStatuses[gameKey] || { status: 'online', note: '' };
    if (state.status === 'online') return true;
    const appearance = GAME_STATUSES[state.status] || GAME_STATUSES.online;
    const safeNote = String(state.note || '').replace(/@/g, '@\u200b');
    const note = safeNote ? `\nNota: ${safeNote}` : '';
    await interaction.editReply(`${appearance.emoji} **${GAMES[gameKey].name} está ${appearance.label.toLowerCase()}.**${note}`);
    return false;
}

function getFreeTrialAccountAgeError(user, now = Date.now()) {
    const createdTimestamp = Number(user?.createdTimestamp);
    if (!Number.isFinite(createdTimestamp) || createdTimestamp <= 0 || createdTimestamp > now) {
        return '❌ No se pudo verificar la antigüedad de tu cuenta de Discord. Inténtalo de nuevo más tarde.';
    }

    const eligibleAt = createdTimestamp + FREE_TRIAL_MIN_ACCOUNT_AGE_DAYS * DAY_IN_MS;
    if (eligibleAt <= now) return null;

    return `❌ Para solicitar la prueba gratis, tu cuenta de Discord debe tener al menos ${FREE_TRIAL_MIN_ACCOUNT_AGE_DAYS} días. Podrás solicitarla <t:${Math.floor(eligibleAt / 1000)}:R>.`;
}

function getTicketOpenerId(channel) {
    const topicMatch = /(?:^|;)drako-ticket-owner=(\d{17,20})(?:;|$)/.exec(channel?.topic || '');
    if (topicMatch) return topicMatch[1];

    const memberOverwrites = [...(channel?.permissionOverwrites?.cache?.values?.() || [])]
        .filter(overwrite =>
            overwrite.type === 1 &&
            overwrite.id !== channel.guild?.id &&
            overwrite.id !== client.user?.id &&
            overwrite.allow.has(PermissionFlagsBits.ViewChannel)
        );
    return memberOverwrites.length === 1 ? memberOverwrites[0].id : null;
}

function getTicketGameKey(channel) {
    const match = /(?:^|;)game=([a-z-]+)(?:;|$)/.exec(channel?.topic || '');
    return match && Object.hasOwn(GAMES, match[1]) ? match[1] : null;
}

function isDrakoTicketChannel(channel) {
    if (!channel || channel.type !== ChannelType.GuildText) return false;
    if (String(channel.topic || '').includes('drako-ticket-owner=')) return true;
    return Boolean(
        channel.parent?.name?.includes('COMUNIDAD') &&
        /^(prueba|compra|soporte)-/.test(channel.name || '')
    );
}

async function grantCustomerRole(guild, userId) {
    const member = await guild.members.fetch(userId);
    const role = guild.roles.cache.find(r => ['💎 Clientes', 'Clientes', 'Cliente VIP', 'Cliente'].includes(r.name));
    if (!role) throw new Error('No existe el rol 💎 Clientes. Ejecuta /setup para sincronizar los roles.');
    if (!member.roles.cache.has(role.id)) {
        if (!role.editable) throw new Error('El bot no puede asignar 💎 Clientes. Sube el rol del bot por encima del rol de clientes.');
        await member.roles.add(role, 'Licencia emitida a cliente');
    }
    return member;
}

async function createTrialTicket(interaction, gameKey) {
    const game = GAMES[gameKey];
    const guild = interaction.guild;
    const accountAgeError = getFreeTrialAccountAgeError(interaction.user);
    if (accountAgeError) return interaction.editReply(accountAgeError);
    if (!await ensureGameOnlineForInteraction(interaction, gameKey)) return;
    const claim = await createTrialClaim(guild.id, interaction.user.id, gameKey);

    if (claim.claim_status === 'approved') {
        return interaction.editReply('Ya reclamaste tu prueba gratuita de 1 día anteriormente.');
    }

    if (!claim.was_created && claim.existing_ticket_channel_id) {
        return interaction.editReply(`Ya tienes una solicitud pendiente: <#${claim.existing_ticket_channel_id}>`);
    }

    const category = guild.channels.cache.find(
        c => c.type === ChannelType.GuildCategory && c.name.includes('COMUNIDAD')
    );

    const ticketChannel = await guild.channels.create({
        name: `prueba-${interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)}`,
        topic: `drako-ticket-owner=${interaction.user.id};kind=trial;game=${gameKey}`,
        type: ChannelType.GuildText,
        parent: category?.id,
        permissionOverwrites: [
            { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
            {
                id: interaction.user.id,
                allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles]
            }
        ]
    });

    await updateTrialClaim(claim.claim_id, { ticket_channel_id: ticketChannel.id });

    const embed = new EmbedBuilder()
        .setColor(COLOR_GREEN)
        .setTitle(`🎁 Prueba 1 Día Gratis — ${game.name} (${game.type})`)
        .setDescription(
            `Hola ${interaction.user}, sigue estos 2 pasos para recibir tu key de 24 horas por privado:\n\n` +
            `1. Sígueme en mis redes y dale **like** a mis videos.\n` +
            `2. **Sube aquí mismo la captura de pantalla**.\n\n` +
            `En cuanto sea aprobada, el bot te enviará tu key automáticamente por DM.`
        );

    const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('close_ticket').setLabel('Cerrar Ticket').setStyle(ButtonStyle.Secondary)
    );

    await ticketChannel.send({ content: `${interaction.user}`, embeds: [embed], components: [closeRow] });
    return interaction.editReply(`Canal creado: ${ticketChannel}. Sube ahí tu captura.`);
}

async function createGeneralTicket(interaction, tipo, gameKey = null) {
    const guild = interaction.guild;
    if (gameKey && !await ensureGameOnlineForInteraction(interaction, gameKey)) return;
    const category = guild.channels.cache.find(
        c => c.type === ChannelType.GuildCategory && c.name.includes('COMUNIDAD')
    );

    const prefix = tipo === 'compra' ? 'compra' : 'soporte';
    const ticketChannel = await guild.channels.create({
        name: `${prefix}-${interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)}`,
        topic: `drako-ticket-owner=${interaction.user.id};kind=${tipo}${gameKey ? `;game=${gameKey}` : ''}`,
        type: ChannelType.GuildText,
        parent: category?.id,
        permissionOverwrites: [
            { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
            {
                id: interaction.user.id,
                allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles]
            }
        ]
    });

    const gameLine = gameKey && GAMES[gameKey]
        ? `• **Juego seleccionado:** ${GAMES[gameKey].name} (${GAMES[gameKey].type})\n`
        : `• **Juego:** Free Fire / CS2 / Roblox / ROB RUN / Minecraft\n`;

    const embed = new EmbedBuilder()
        .setColor(COLOR_GREEN)
        .setTitle(tipo === 'compra' ? '🛒 Ticket de Compra — DrakoStore' : '🛠️ Ticket de Soporte — DrakoStore')
        .setDescription(
            tipo === 'compra'
                ? `Hola ${interaction.user}, indícanos los datos de tu pedido:\n\n` +
                  gameLine +
                  `• **Plan:** 1 Día ($1.50) · 7 Días ($6) · 30 Días ($12) · 90 Días ($25)\n` +
                  `• **Método de pago:** Yape / Plin / Binance Pay\n\n` +
                  `Un administrador te atenderá en breve.`
                : `Hola ${interaction.user}, cuéntanos en qué podemos ayudarte (instalación, licencia, dudas o soporte técnico) y adjunta capturas si es necesario.`
        );

    const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('close_ticket').setLabel('Cerrar Ticket').setStyle(ButtonStyle.Secondary)
    );

    await ticketChannel.send({ content: `${interaction.user}`, embeds: [embed], components: [closeRow] });
    return interaction.editReply(`Ticket creado: ${ticketChannel}`);
}

// ==================== 8. INTERACCIONES ====================
client.on('interactionCreate', async (interaction) => {
    try {
        if (interaction.isChatInputCommand()) {
            const dispatchDelayMs = Math.max(0, Date.now() - interaction.createdTimestamp);
            console.log(`[COMMAND RECEIVED] /${interaction.commandName} user=${interaction.user.id} guild=${interaction.guildId || 'DM'} delay=${dispatchDelayMs}ms`);
        }
        // --- SLASH COMMANDS ---
        if (interaction.isChatInputCommand()) {
            if (interaction.commandName === 'darrol' || interaction.commandName === 'quitarrol') {
                const guild = interaction.guild;
                if (!guild || guild.id !== process.env.GUILD_ID || !isOwnerOrStaff(interaction)) {
                    return interaction.reply({ content: 'Solo Owner o Staff del servidor oficial puede gestionar roles.', ephemeral: true });
                }
                if (!isStaffOpsChannel(interaction)) {
                    return interaction.reply({ content: `Usa /${interaction.commandName} dentro de ${STAFF_CATEGORY_NAME}.`, ephemeral: true });
                }

                await interaction.deferReply({ ephemeral: true });
                const targetUser = interaction.options.getUser('usuario', true);
                const target = await guild.members.fetch(targetUser.id).catch(() => null);
                const role = interaction.options.getRole('rol', true);
                const botMember = guild.members.me;
                if (!target) return interaction.editReply('Ese usuario no es miembro de este servidor.');
                if (role.id === guild.id || role.managed) {
                    return interaction.editReply('No puedes gestionar @everyone ni roles administrados por integraciones/bots.');
                }
                if (!role.editable || !botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
                    return interaction.editReply('No puedo gestionar ese rol. Revisa que tenga Manage Roles y que el rol del bot esté por encima del rol seleccionado.');
                }
                if (target.id === guild.ownerId) {
                    return interaction.editReply('Por seguridad, estos comandos no modifican los roles del dueño del servidor.');
                }

                const privilegedRole = role.permissions.has(PermissionFlagsBits.Administrator) ||
                    ['👑 Owner', 'Owner', '🛡️ Staff', 'Staff', '🔧 Administrador'].includes(role.name);
                const targetIsPrivileged = target.roles.cache.some(r =>
                    ['👑 Owner', 'Owner', '🛡️ Staff', 'Staff', '🔧 Administrador'].includes(r.name) ||
                    r.permissions.has(PermissionFlagsBits.Administrator)
                );
                if (privilegedRole || targetIsPrivileged) {
                    return interaction.editReply('Por seguridad, estos comandos no pueden asignar/quitar roles Owner, Staff o Administrador ni modificar miembros con esos privilegios.');
                }

                const adding = interaction.commandName === 'darrol';
                const alreadyHas = target.roles.cache.has(role.id);
                if ((adding && alreadyHas) || (!adding && !alreadyHas)) {
                    return interaction.editReply(adding ? `${target} ya tiene el rol ${role}.` : `${target} no tiene el rol ${role}.`);
                }
                try {
                    if (adding) await target.roles.add(role, `Asignado por ${interaction.user.tag} mediante /darrol`);
                    else await target.roles.remove(role, `Retirado por ${interaction.user.tag} mediante /quitarrol`);
                    return interaction.editReply(adding ? `✅ Se asignó ${role} a ${target}.` : `✅ Se quitó ${role} a ${target}.`);
                } catch (err) {
                    console.error(`[ROLE ${adding ? 'ADD' : 'REMOVE'} ERROR]`, err.message);
                    return interaction.editReply('No pude actualizar ese rol. Confirma los permisos del bot y su posición en la jerarquía.');
                }
            }

            if (interaction.commandName === 'dar-admin') {
                const guild = interaction.guild;
                if (!guild || guild.id !== process.env.GUILD_ID || !isOwnerOrStaff(interaction)) {
                    return interaction.reply({ content: 'Solo Owner o Staff del servidor autorizado pueden usar este comando.', ephemeral: true });
                }
                if (!isStaffOpsChannel(interaction)) {
                    return interaction.reply({ content: `Usa este comando dentro de la categoría privada ${STAFF_CATEGORY_NAME}.`, ephemeral: true });
                }
                const target = interaction.options.getMember('usuario');
                if (!target || target.user.username.toLowerCase() !== 'ray23235611') {
                    return interaction.reply({ content: 'Por seguridad, este comando solo puede asignar el rol al usuario exacto ray23235611.', ephemeral: true });
                }
                if (target.id === guild.ownerId) {
                    return interaction.reply({ content: 'El dueño actual del servidor ya tiene control total.', ephemeral: true });
                }
                await interaction.deferReply({ ephemeral: true });
                try {
                    let adminRole = guild.roles.cache.find(role => role.name === '🔧 Administrador');
                    if (!adminRole) {
                        adminRole = await guild.roles.create({
                            name: '🔧 Administrador',
                            permissions: [PermissionFlagsBits.Administrator],
                            reason: `Rol dedicado para ray23235611; solicitado por ${interaction.user.tag}`
                        });
                    } else if (!adminRole.permissions.has(PermissionFlagsBits.Administrator)) {
                        return interaction.editReply('Ya existe 🔧 Administrador sin permiso Administrador. No modifiqué el rol para evitar afectar a sus otros miembros; revisa ese rol manualmente.');
                    }
                    if (target.roles.cache.has(adminRole.id)) {
                        return interaction.editReply(`@${target.user.username} ya tiene el rol 🔧 Administrador.`);
                    }
                    await target.roles.add(adminRole, `Asignación solicitada por ${interaction.user.tag} mediante /dar-admin`);
                    return interaction.editReply(`✅ Se asignó 🔧 Administrador únicamente a @${target.user.username}.`);
                } catch (err) {
                    console.error('[DAR ADMIN ERROR]', err);
                    return interaction.editReply('No pude asignar el rol. Verifica que el bot tenga Administrador y que su rol esté por encima de 🔧 Administrador y del miembro.');
                }
            }
            if (interaction.commandName === 'panel-login') {
                const guild = interaction.guild;
                if (!guild || guild.id !== process.env.GUILD_ID || !isOwnerOrStaff(interaction)) {
                    return interaction.reply({ content: 'Solo Owner o Staff del servidor autorizado pueden iniciar sesión.', ephemeral: true });
                }
                const code = String(crypto.randomInt(0, 100000000)).padStart(8, '0');
                const expiresAt = Date.now() + 2 * 60 * 1000;
                panelCodes.set(hashPanelSecret(code), { userId: interaction.user.id,
                    displayName: interaction.member?.displayName || interaction.user.username,
                    role: isOwner(interaction) ? 'owner' : 'staff', expiresAt });
                setTimeout(() => panelCodes.delete(hashPanelSecret(code)), 2 * 60 * 1000).unref?.();
                return interaction.reply({ content: `Código de acceso (válido por 2 minutos y de un solo uso): **${code}**`, ephemeral: true });
            }

            if (interaction.commandName === 'setup' || interaction.commandName === 'update') {
                if (interaction.commandName === 'setup' && !isOwner(interaction)) {
                    return interaction.reply({ content: 'Solo el Owner puede ejecutar /setup.', ephemeral: true });
                }
                if (interaction.commandName === 'update' && !isOwnerOrStaff(interaction)) {
                    return interaction.reply({ content: 'Solo Owner o Staff pueden ejecutar /update.', ephemeral: true });
                }
                if (!isStaffOpsChannel(interaction)) {
                    return interaction.reply({ content: `Usa este comando dentro de la categoría privada ${STAFF_CATEGORY_NAME}.`, ephemeral: true });
                }
                await interaction.deferReply({ ephemeral: true });
                const summary = await syncServer(interaction.guild);
                connectToSupportVoice(interaction.guild);
                return interaction.editReply(
                    `✅ **Sincronización completada (${interaction.commandName === 'setup' ? 'Setup' : 'Update'})**\n` +
                    `• Roles creados: **${summary.rolesCreated}** | verificados/actualizados: **${summary.rolesUpdated}**\n` +
                    `• Canales creados: **${summary.created}** | verificados/actualizados: **${summary.updated}** | duplicados eliminados: **${summary.duplicatesRemoved || 0}**\n` +
                    `• Jerarquía de roles: **👑 Owner → 🛡️ Staff → 🎥 Creator → 🤝 Partner → 🤖 Bots → 💎 Clientes → Miembro**\n` +
                    `• Paneles e imágenes actualizados sin duplicados.\n` +
                    `• Bot conectado a **${VOICE_CHANNEL_NAME}**.`
                );
            }

            if (interaction.commandName === 'setstatus') {
                if (!isOwnerOrStaff(interaction)) {
                    return interaction.reply({ content: 'Solo Owner o Staff pueden cambiar estados.', ephemeral: true });
                }
                if (!isStaffOpsChannel(interaction)) {
                    return interaction.reply({ content: `Usa /setstatus dentro de la categoría privada ${STAFF_CATEGORY_NAME}.`, ephemeral: true });
                }

                await interaction.deferReply({ ephemeral: true });
                const gameKey = interaction.options.getString('juego');
                const status = interaction.options.getString('estado');
                const note = interaction.options.getString('nota') || '';
                try {
                    console.log(`[GAME STATUS] Solicitud: ${gameKey} -> ${status} por ${interaction.user.id}`);
                    const statusInfo = GAME_STATUSES[status];
                    await interaction.editReply(`${statusInfo.emoji} Estado guardado para **${GAMES[gameKey].name}**. Actualizando su panel...`);
                    await updateGameStatus(interaction.guild, { gameKey, status, note, userId: interaction.user.id });
                    console.log(`[GAME STATUS] Panel actualizado: ${gameKey} -> ${status}`);
                    return interaction.editReply(
                        `${statusInfo.emoji} **${GAMES[gameKey].name}: ${statusInfo.label}.** ` +
                        (note ? `Nota: ${note}` : 'Panel y canal actualizados.')
                    );
                } catch (err) {
                    console.error('[GAME STATUS ERROR]', err.message);
                    return interaction.editReply('❌ No se pudo guardar o publicar el estado. Revisa la conexión a Supabase e inténtalo de nuevo.');
                }
            }

            if (interaction.commandName === 'setloader') {
                if (!isOwner(interaction)) {
                    return interaction.reply({ content: 'Solo el Owner puede configurar enlaces de descarga.', ephemeral: true });
                }
                if (!isStaffOpsChannel(interaction)) {
                    return interaction.reply({ content: `Usa /setloader dentro de la categoría privada ${STAFF_CATEGORY_NAME}.`, ephemeral: true });
                }

                const gameKey = interaction.options.getString('juego');
                const rawLink = interaction.options.getString('enlace').trim();
                const enabled = rawLink.toLowerCase() !== 'off';
                let url = null;
                if (enabled) {
                    try {
                        const parsed = new URL(rawLink);
                        if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) {
                            throw new Error('invalid URL');
                        }
                        url = parsed.toString();
                    } catch {
                        return interaction.reply({ content: 'Enlace inválido. Usa una URL HTTPS válida o escribe `off` para desactivar la descarga.', ephemeral: true });
                    }
                }

                await interaction.deferReply({ ephemeral: true });
                try {
                    await saveGameLoaderOverride({
                        guildId: interaction.guildId,
                        gameKey,
                        url,
                        enabled,
                        userId: interaction.user.id
                    });
                    return interaction.editReply(enabled
                        ? `✅ Enlace de descarga actualizado para **${GAMES[gameKey].name}**: ${url}`
                        : `🚫 Descarga desactivada para **${GAMES[gameKey].name}**. Escribe un enlace HTTPS con /setloader para volver a activarla.`
                    );
                } catch (err) {
                    console.error('[SETLOADER ERROR]', err);
                    return interaction.editReply('❌ No se pudo guardar el enlace en Supabase. Inténtalo de nuevo.');
                }
            }

            if (interaction.commandName === 'generarprueba') {
                if (!isOwnerOrStaff(interaction)) {
                    return interaction.reply({ content: 'Solo Owner o Staff pueden generar pruebas gratis.', ephemeral: true });
                }
                if (!isDrakoTicketChannel(interaction.channel)) {
                    return interaction.reply({ content: 'Usa /generarprueba dentro de un ticket de compra, soporte o prueba gratis.', ephemeral: true });
                }

                await interaction.deferReply({ ephemeral: true });
                try {
                    const ticketChannel = interaction.channel;
                    const openerId = getTicketOpenerId(ticketChannel);
                    if (!openerId) {
                        return interaction.editReply('No pude identificar con seguridad quién abrió este ticket. No se generó ninguna licencia.');
                    }

                    const opener = await client.users.fetch(openerId);
                    const accountAgeError = getFreeTrialAccountAgeError(opener);
                    if (accountAgeError) {
                        await ticketChannel.send(`${opener}, no se puede emitir la prueba gratis: tu cuenta de Discord debe tener al menos ${FREE_TRIAL_MIN_ACCOUNT_AGE_DAYS} días.`).catch(() => {});
                        return interaction.editReply(`No se generó ninguna licencia. ${accountAgeError}`);
                    }

                    const linkedClaim = await getTrialClaimByChannel(ticketChannel.id);
                    const activeLinkedClaim = linkedClaim && ['pending', 'approved'].includes(linkedClaim.status)
                        ? linkedClaim
                        : null;
                    if (activeLinkedClaim && (
                        activeLinkedClaim.guild_id !== interaction.guildId ||
                        activeLinkedClaim.discord_user_id !== openerId
                    )) {
                        return interaction.editReply('El ticket está vinculado a una solicitud de otra persona o servidor; no se generó ninguna licencia.');
                    }

                    const requestedGame = interaction.options.getString('juego');
                    const inferredGame = activeLinkedClaim?.game_key || getTicketGameKey(ticketChannel);
                    if (requestedGame && inferredGame && requestedGame !== inferredGame) {
                        return interaction.editReply(`Este ticket corresponde a **${GAMES[inferredGame].name}**. No se generó una prueba para otro juego.`);
                    }
                    const gameKey = inferredGame || requestedGame;
                    if (!gameKey || !Object.hasOwn(GAMES, gameKey)) {
                        return interaction.editReply('Indica la opción `juego` para emitir la prueba gratis en este ticket.');
                    }

                    const claim = await createTrialClaim(interaction.guildId, openerId, gameKey);
                    if (!claim?.claim_id) throw new Error('Supabase no devolvió el identificador de la solicitud.');
                    if (claim.claim_game_key !== gameKey) {
                        return interaction.editReply(`Esta persona ya usó o tiene una prueba gratis de **${GAMES[claim.claim_game_key]?.name || claim.claim_game_key}**. No se generó otra.`);
                    }
                    if (!['pending', 'approved'].includes(claim.claim_status)) {
                        return interaction.editReply(`No se puede emitir la prueba porque la solicitud está en estado \`${claim.claim_status}\`.`);
                    }

                    if (claim.claim_status === 'pending') {
                        const statuses = await loadGameStatuses(interaction.guildId);
                        const status = statuses[gameKey]?.status || 'online';
                        if (status !== 'online') {
                            const statusInfo = GAME_STATUSES[status] || GAME_STATUSES.maintenance;
                            return interaction.editReply(`${statusInfo.emoji} No se emitió la prueba: **${GAMES[gameKey].name}** está ${statusInfo.label.toLowerCase()}.`);
                        }
                    }

                    const license = await approveTrialClaim(claim.claim_id, interaction.user.id);
                    if (license.discord_user_id !== openerId || license.game_key !== gameKey) {
                        throw new Error('La licencia devuelta no coincide con el autor del ticket y el juego elegido.');
                    }

                    const loaderUrl = await getLoaderUrl(gameKey, interaction.guildId);
                    const dmEmbed = new EmbedBuilder()
                        .setColor(COLOR_GREEN)
                        .setTitle(license.result_status === 'already_approved'
                            ? '🔁 Reenvío de tu prueba gratis de 1 día'
                            : '🎁 Tu prueba gratis de 1 día fue generada')
                        .setDescription(
                            `Prueba para **${GAMES[gameKey].name}** (${GAMES[gameKey].type}).\n\n` +
                            `**🔑 Tu Key (24 horas):**\n\`\`\`${license.key}\`\`\`\n` +
                            `${loaderUrl ? `**📥 Descargar Loader:** ${loaderUrl}` : '**📥 Loader:** Descarga desactivada por Owner.'}\n\n` +
                            `Los días empiezan a contar al activar la key por primera vez. Una key solo admite una PC (HWID).`
                        )
                        .setFooter({ text: 'DrakoStore • Prueba gratis de 1 día' })
                        .setTimestamp();
                    const messagePayload = {
                        embeds: [dmEmbed],
                        components: getLoaderDownloadComponents(gameKey, loaderUrl)
                    };

                    let dmSent = true;
                    try {
                        await opener.send(messagePayload);
                    } catch {
                        dmSent = false;
                    }

                    if (dmSent) {
                        await ticketChannel.send(`✅ ${opener}, te envié por mensaje privado tu prueba gratis de **${GAMES[gameKey].name}**.`).catch(() => {});
                    } else {
                        await ticketChannel.send({
                            content: `${opener}, no pude enviarte un DM; aquí tienes tu prueba gratis:`,
                            ...messagePayload
                        });
                    }

                    return interaction.editReply(dmSent
                        ? `✅ ${license.result_status === 'already_approved' ? 'Reenvié la key existente' : 'Generé y envié la key'} de **${GAMES[gameKey].name}** a <@${openerId}> por DM.`
                        : `✅ ${license.result_status === 'already_approved' ? 'Recuperé la key existente' : 'Generé la key'} de **${GAMES[gameKey].name}** y la dejé en este ticket porque los DMs están cerrados.`
                    );
                } catch (err) {
                    console.error('[GENERARPRUEBA ERROR]', err);
                    return interaction.editReply('❌ No se pudo generar o entregar la prueba. La solicitud se conserva para poder volver a intentarlo; revisa los logs del bot.');
                }
            }

            if (interaction.commandName === 'genkeyticket' || interaction.commandName === 'genkeycliente') {
                if (!isOwnerOrStaff(interaction)) {
                    return interaction.reply({ content: 'Solo Owner o Staff pueden generar licencias para clientes.', ephemeral: true });
                }

                const isTicketCommand = interaction.commandName === 'genkeyticket';
                if (isTicketCommand && !isDrakoTicketChannel(interaction.channel)) {
                    return interaction.reply({ content: 'Usa /genkeyticket dentro del ticket del cliente.', ephemeral: true });
                }
                if (!isTicketCommand && !isStaffOpsChannel(interaction)) {
                    return interaction.reply({ content: `Usa /genkeycliente dentro de la categoría privada ${STAFF_CATEGORY_NAME}.`, ephemeral: true });
                }

                const gameKey = interaction.options.getString('juego');
                const durationDays = interaction.options.getInteger('plan');
                let targetUser;

                if (isTicketCommand) {
                    const openerId = getTicketOpenerId(interaction.channel);
                    if (!openerId) {
                        return interaction.reply({ content: 'No pude identificar con seguridad quién abrió este ticket. No se generó ninguna licencia.', ephemeral: true });
                    }
                    const ticketGame = getTicketGameKey(interaction.channel);
                    if (ticketGame && ticketGame !== gameKey) {
                        return interaction.reply({ content: `Este ticket corresponde a **${GAMES[ticketGame].name}**. Elige ese juego para generar la key.`, ephemeral: true });
                    }
                    targetUser = await client.users.fetch(openerId).catch(() => null);
                    if (!targetUser) {
                        return interaction.reply({ content: 'No pude obtener la cuenta de Discord del autor del ticket.', ephemeral: true });
                    }
                } else {
                    targetUser = interaction.options.getUser('cliente', true);
                }

                await interaction.deferReply({ ephemeral: true });
                let license;
                let loaderUrl;
                try {
                    await interaction.guild.members.fetch(targetUser.id);
                    loaderUrl = await getLoaderUrl(gameKey, interaction.guildId);
                    license = await createLicenseInSupabase({
                        gameKey,
                        durationDays,
                        discordUserId: targetUser.id
                    });
                } catch (err) {
                    console.error(`[${interaction.commandName.toUpperCase()} ERROR]`, err);
                    return interaction.editReply(`❌ No se pudo generar la key: \`${err.message}\``);
                }

                let customerRoleGranted = true;
                try {
                    await grantCustomerRole(interaction.guild, targetUser.id);
                } catch (err) {
                    customerRoleGranted = false;
                    console.error('[CUSTOMER ROLE ERROR]', err.message);
                }

                const game = GAMES[gameKey];
                const licenseEmbed = new EmbedBuilder()
                    .setColor(COLOR_GREEN)
                    .setTitle(`🔑 Licencia generada — ${game.name} (${game.type})`)
                    .setDescription(
                        `Hola ${targetUser}, aquí tienes tu licencia:\n\n` +
                        `**🎮 Juego:** ${game.name} (\`${game.type}\`)\n` +
                        `**⏳ Plan:** ${PLAN_LABELS[durationDays] || `${durationDays} días`}\n` +
                        `**🔑 Tu key:**\n\`\`\`${license.key}\`\`\`\n` +
                        `${loaderUrl ? `**📥 Descargar loader:** ${loaderUrl}` : '**📥 Loader:** Descarga desactivada por Owner.'}\n\n` +
                        `Los días empiezan a contar al activar la key. Una key solo admite una PC (HWID).`
                    )
                    .setFooter({ text: 'DrakoStore • Licencia de cliente' })
                    .setTimestamp();
                const licensePayload = {
                    embeds: [licenseEmbed],
                    components: getLoaderDownloadComponents(gameKey, loaderUrl)
                };

                let dmSent = true;
                try {
                    await targetUser.send(licensePayload);
                } catch {
                    dmSent = false;
                }

                let ticketDelivery = false;
                if (isTicketCommand && !dmSent) {
                    try {
                        await interaction.channel.send({
                            content: `${targetUser}, no pude enviarte un DM; aquí está tu licencia:`,
                            ...licensePayload
                        });
                        ticketDelivery = true;
                    } catch (err) {
                        console.error('[KEY TICKET DELIVERY ERROR]', err.message);
                    }
                }

                const accessMessage = customerRoleGranted
                    ? 'También recibió el rol 💎 Clientes y acceso al chat privado.'
                    : '⚠️ La key se generó, pero no pude dar el rol 💎 Clientes. Revisa jerarquía/permisos del bot y asigna el rol manualmente.';
                const deliveredToUser = dmSent || ticketDelivery;
                if (deliveredToUser) {
                    if (isTicketCommand && dmSent) {
                        await interaction.channel.send(`✅ ${targetUser}, tu key de **${game.name}** fue enviada por DM. ${customerRoleGranted ? 'Ya tienes acceso al chat privado de clientes.' : 'Un Staff debe habilitar tu acceso al chat privado.'}`).catch(() => {});
                    }
                    return interaction.editReply(`✅ Key de **${game.name}** generada y entregada a ${targetUser}. ${accessMessage}`);
                }

                return interaction.editReply({
                    content: `⚠️ No pude enviar la key por DM${isTicketCommand ? ' ni publicarla en el ticket' : ''}. La key quedó aquí solo visible para Staff; entrégala de forma privada. ${accessMessage}`,
                    embeds: [licenseEmbed],
                    components: getLoaderDownloadComponents(gameKey, loaderUrl)
                });
            }

            if (interaction.commandName === 'genkey') {
                if (!isOwnerOrStaff(interaction)) {
                    return interaction.reply({ content: 'Solo Owner o Staff pueden generar licencias.', ephemeral: true });
                }
                if (!isStaffOpsChannel(interaction)) {
                    return interaction.reply({ content: `Usa /genkey dentro de la categoría privada ${STAFF_CATEGORY_NAME}.`, ephemeral: true });
                }
                await interaction.deferReply({ ephemeral: true });
                const gameKey = interaction.options.getString('juego');
                const durationDays = interaction.options.getInteger('plan');
                const targetUser = interaction.options.getUser('cliente');
                const game = GAMES[gameKey];

                try {
                    const loaderUrl = await getLoaderUrl(gameKey, interaction.guildId);
                    const lic = await createLicenseInSupabase({
                        gameKey,
                        durationDays,
                        discordUserId: targetUser?.id || null
                    });

                    // Si se menciono un cliente, asignarle el rol 💎 Clientes automaticamente
                    if (targetUser && interaction.guild) {
                        const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
                        const clientRole = interaction.guild.roles.cache.find(r => r.name === '💎 Clientes');
                        if (member && clientRole && clientRole.editable && !member.roles.cache.has(clientRole.id)) {
                            await member.roles.add(clientRole).catch(() => {});
                        }
                    }

                    const embed = new EmbedBuilder()
                        .setColor(COLOR_GREEN)
                        .setTitle(`🔑 Licencia Generada — ${game.name} (${game.type})`)
                        .setDescription(
                            `${targetUser ? `Hola ${targetUser}, aquí tienes tu licencia lista para usar:\n\n` : ''}` +
                            `**🎮 Juego:** ${game.name} (\`${game.type}\`)\n` +
                            `**⏳ Plan:** ${PLAN_LABELS[durationDays] || `${durationDays} días`}\n` +
                            `**🔑 Tu Key:**\n\`\`\`${lic.key}\`\`\`\n` +
                            `${loaderUrl ? `**📥 Descargar Loader:** ${loaderUrl}` : '**📥 Loader:** Descarga desactivada por Owner.'}\n\n` +
                            `• Los días empiezan a contar desde que activas la key por primera vez.\n` +
                            `• \`1 key = 1 PC\` (bloqueo automático por HWID).`
                        )
                        .setFooter({ text: 'DrakoStore • Licencia generada en Supabase' })
                        .setTimestamp();

                    return interaction.editReply({
                        content: targetUser ? `${targetUser}` : undefined,
                        embeds: [embed],
                        components: getLoaderDownloadComponents(gameKey, loaderUrl)
                    });
                } catch (err) {
                    console.error('[GENKEY ERROR]', err);
                    return interaction.editReply(`❌ No se pudo generar la key: \`${err.message}\``);
                }
            }

            if (interaction.commandName === 'ban') {
                if (!interaction.guild || interaction.guild.id !== process.env.GUILD_ID || !isOwnerOrStaff(interaction)) {
                    return interaction.reply({ content: 'Solo Owner o Staff del servidor autorizado pueden usar /ban.', ephemeral: true });
                }
                if (!isStaffOpsChannel(interaction)) {
                    return interaction.reply({ content: `Usa /ban dentro de la categoría privada ${STAFF_CATEGORY_NAME}.`, ephemeral: true });
                }

                const targetUser = interaction.options.getUser('usuario', true);
                if (targetUser.id === interaction.user.id || targetUser.id === client.user.id || targetUser.id === interaction.guild.ownerId) {
                    return interaction.reply({ content: 'No puedes banearte a ti mismo, al bot ni al dueño del servidor.', ephemeral: true });
                }

                const reason = interaction.options.getString('motivo')?.trim();
                await interaction.deferReply({ ephemeral: true });
                const targetMember = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
                if (!targetMember) {
                    return interaction.editReply('Ese usuario no es miembro de este servidor.');
                }
                if (!isOwner(interaction) && targetMember.roles.cache.some(role => ['👑 Owner', 'Owner', '🛡️ Staff', 'Staff'].includes(role.name))) {
                    return interaction.editReply('Staff solo puede banear miembros que no tengan rol Owner o Staff.');
                }
                if (!interaction.guild.members.me?.permissions.has(PermissionFlagsBits.BanMembers) || !targetMember.bannable) {
                    return interaction.editReply('No puedo banear a ese miembro: verifica que el bot tenga permiso Ban Members y un rol por encima del objetivo.');
                }

                try {
                    await targetMember.ban({
                        deleteMessageSeconds: 0,
                        reason: `${reason || 'Moderación por raid'} | solicitado por ${interaction.user.tag} (${interaction.user.id})`
                    });
                    console.log(`[MOD BAN] ${targetUser.id} baneado por ${interaction.user.id} en ${interaction.guild.id}`);
                    return interaction.editReply(`✅ <@${targetUser.id}> fue baneado.${reason ? ` Motivo: ${reason}` : ''}`);
                } catch (err) {
                    console.error('[MOD BAN ERROR]', err.message);
                    return interaction.editReply('❌ No se pudo completar el baneo. Comprueba los permisos y la jerarquía del bot.');
                }
            }

            if (interaction.commandName === 'resethwid') {
                if (!isOwner(interaction)) {
                    return interaction.reply({ content: 'Solo el Owner puede resetear HWIDs.', ephemeral: true });
                }
                await interaction.deferReply({ ephemeral: true });
                const key = interaction.options.getString('key').trim();
                try {
                    const updated = await resetHwidInSupabase(key);
                    if (!updated) {
                        return interaction.editReply(`❌ No se encontró la key \`${key}\` en Supabase.`);
                    }
                    return interaction.editReply(`✅ HWID reseteado correctamente para la key \`${updated.key}\` (${GAMES[updated.game]?.name || updated.game}). Ya puede activarse en una nueva PC.`);
                } catch (err) {
                    console.error('[RESETHWID ERROR]', err);
                    return interaction.editReply(`❌ Error al resetear HWID: \`${err.message}\``);
                }
            }

            if (interaction.commandName === 'revoke') {
                if (!isOwner(interaction)) {
                    return interaction.reply({ content: 'Solo el Owner puede revocar licencias.', ephemeral: true });
                }
                await interaction.deferReply({ ephemeral: true });
                const key = interaction.options.getString('key').trim();
                try {
                    const revoked = await revokeLicenseInSupabase(key);
                    if (!revoked) return interaction.editReply('❌ No se encontró esa licencia.');
                    return interaction.editReply(`✅ Licencia \`${revoked.license_key}\` revocada. Estado: \`${revoked.new_status}\`.`);
                } catch (err) {
                    console.error('[REVOKE ERROR]', err);
                    return interaction.editReply('❌ No se pudo revocar la licencia. Revisa la key e inténtalo de nuevo.');
                }
            }

            if (interaction.commandName === 'adddays') {
                if (!isOwner(interaction)) {
                    return interaction.reply({ content: 'Solo el Owner puede ampliar licencias.', ephemeral: true });
                }
                await interaction.deferReply({ ephemeral: true });
                const key = interaction.options.getString('key').trim();
                const days = interaction.options.getInteger('dias');
                try {
                    const extended = await extendLicenseInSupabase(key, days);
                    if (!extended) return interaction.editReply('❌ No se encontró esa licencia.');
                    const expiry = extended.expires_at ? ` Nueva fecha de vencimiento: <t:${Math.floor(new Date(extended.expires_at).getTime() / 1000)}:F>.` : '';
                    return interaction.editReply(`✅ Se añadieron **${extended.added_days} días** a \`${extended.license_key}\`. Duración total: **${extended.total_duration_days} días**.${expiry}`);
                } catch (err) {
                    console.error('[ADDDAYS ERROR]', err);
                    return interaction.editReply('❌ No se pudo ampliar la licencia. Comprueba que exista y no esté revocada.');
                }
            }

            if (!interaction.replied && !interaction.deferred) {
                return interaction.reply({
                    content: 'Este comando no tiene un handler activo en esta versión del bot. Avisa al Owner para sincronizar los comandos.',
                    ephemeral: true
                });
            }
        }

        // --- BOTONES DE INFORMACION EN CANALES DE TIENDA ---
        if (interaction.isButton() && interaction.customId.startsWith('info_features_')) {
            const gameKey = interaction.customId.replace('info_features_', '');
            const g = GAMES[gameKey];
            if (!g) return;

            const embed = new EmbedBuilder()
                .setColor(COLOR_GREEN)
                .setTitle(`✨ Funciones completas — ${g.name} (${g.type})`)
                .setDescription(g.fullFeatures.join('\n'))
                .setFooter({ text: `Más info y video demo en ${WEB_URL}/juego?id=${g.slug}` });

            return interaction.reply({ embeds: [embed], ephemeral: true });
        }

        if (interaction.isButton() && interaction.customId === 'partner_project_apply') {
            if (!interaction.guild || interaction.guild.id !== process.env.GUILD_ID) {
                return interaction.reply({ content: 'Las solicitudes de proyectos solo están disponibles en el servidor oficial.', ephemeral: true });
            }
            const modal = new ModalBuilder()
                .setCustomId('partner_project_application')
                .setTitle('Pedir proyecto · Request project');
            const fields = [
                ['project_brand', 'Nombre de marca / Brand name', 'Nombre del proyecto o marca', 150],
                ['project_game', 'Juego y plataforma / Game & platform', 'Ejemplo: juego y Windows, Android, etc.', 300],
                ['project_scope', 'Qué necesitas / What you need', 'Loader, panel, bot, overlay u otro', 1000],
                ['project_branding', 'Logo y colores / Logo & colors', 'Describe o pega el enlace de tus assets', 800],
                ['project_budget', 'Presupuesto y plazo / Budget & timeline', 'Rango de presupuesto y fecha objetivo', 500]
            ].map(([id, label, placeholder, maxLength]) => new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId(id)
                    .setLabel(label)
                    .setPlaceholder(placeholder)
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(true)
                    .setMaxLength(maxLength)
            ));
            modal.addComponents(...fields);
            return interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === 'partner_project_application') {
            if (!interaction.guild || interaction.guild.id !== process.env.GUILD_ID) {
                return interaction.reply({ content: 'Las solicitudes de proyectos solo están disponibles en el servidor oficial.', ephemeral: true });
            }
            const reviewChannel = interaction.guild.channels.cache.find(ch => ch.name === '📨｜solicitudes-partners' && ch.type === ChannelType.GuildText);
            if (!reviewChannel) {
                return interaction.reply({ content: 'No encontré el canal privado de revisión. Avísale a Owner o Staff para que ejecute /update.', ephemeral: true });
            }
            const value = id => interaction.fields.getTextInputValue(id).trim() || 'No indicado';
            const request = new EmbedBuilder()
                .setColor(0xF39C12)
                .setTitle('💼 Nueva solicitud de proyecto')
                .setDescription(`Solicitante: <@${interaction.user.id}> · ID: ${interaction.user.id}`)
                .addFields(
                    { name: 'Marca / Brand', value: value('project_brand') },
                    { name: 'Juego y plataforma / Game & platform', value: value('project_game') },
                    { name: 'Alcance / Scope', value: value('project_scope') },
                    { name: 'Marca visual / Branding', value: value('project_branding') },
                    { name: 'Presupuesto y plazo / Budget & timeline', value: value('project_budget') }
                )
                .setThumbnail(interaction.user.displayAvatarURL())
                .setTimestamp();
            await reviewChannel.send({
                content: `Nueva solicitud de proyecto de <@${interaction.user.id}>`,
                embeds: [request],
                allowedMentions: { parse: [] }
            });
            return interaction.reply({ content: '✅ Tu solicitud se envió a Owner/Staff. Te responderemos con una propuesta por ticket. · Your request was sent to Owner/Staff.', ephemeral: true });
        }

        if (interaction.isButton() && interaction.customId === 'creator_apply') {
            if (!interaction.guild || interaction.guild.id !== process.env.GUILD_ID) {
                return interaction.reply({ content: 'La postulación solo está disponible en el servidor oficial.', ephemeral: true });
            }
            const modal = new ModalBuilder()
                .setCustomId('creator_application')
                .setTitle('Postulación Creator · Creator application');
            const fields = [
                ['creator_platform', 'Redes y enlaces / Social links', 'TikTok, YouTube, Twitch, etc. URL(s)', 1000],
                ['creator_followers', 'Seguidores / Followers', 'Seguidores por plataforma', 150],
                ['creator_content', 'Contenido reciente / Recent content', 'Enlaces a videos o streams recientes', 1000],
                ['creator_product', 'Producto probado / Product tried', 'Juego/producto y cuándo lo probaste o compraste', 500],
                ['creator_discord_age', 'Antigüedad Discord / Account age', 'Confirma que tu cuenta tiene 3 meses o más', 150]
            ].map(([id, label, placeholder, maxLength]) => new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId(id)
                    .setLabel(label)
                    .setPlaceholder(placeholder)
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(true)
                    .setMaxLength(maxLength)
            ));
            modal.addComponents(...fields);
            return interaction.showModal(modal);
        }

        if (interaction.isModalSubmit() && interaction.customId === 'creator_application') {
            if (!interaction.guild || interaction.guild.id !== process.env.GUILD_ID) {
                return interaction.reply({ content: 'La postulación solo está disponible en el servidor oficial.', ephemeral: true });
            }
            const reviewChannel = interaction.guild.channels.cache.find(ch => ch.name === '📨｜solicitudes-creator' && ch.type === ChannelType.GuildText);
            if (!reviewChannel) {
                return interaction.reply({ content: 'No encontré el canal privado de revisión. Avísale a Owner o Staff para que ejecute /update.', ephemeral: true });
            }
            const submitted = id => interaction.fields.getTextInputValue(id).trim();
            const application = new EmbedBuilder()
                .setColor(0xF39C12)
                .setTitle('🎥 Nueva postulación Creator')
                .setDescription(`Solicitante: <@${interaction.user.id}> · ID: ${interaction.user.id}`)
                .addFields(
                    { name: 'Redes y enlaces · Social links', value: submitted('creator_platform') },
                    { name: 'Seguidores · Followers', value: submitted('creator_followers') },
                    { name: 'Contenido reciente · Recent content', value: submitted('creator_content') },
                    { name: 'Producto probado/comprado · Product tried/bought', value: submitted('creator_product') },
                    { name: 'Antigüedad de Discord · Account age', value: submitted('creator_discord_age') }
                )
                .setThumbnail(interaction.user.displayAvatarURL())
                .setTimestamp();
            const reviewButtons = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`creator_accept:${interaction.user.id}`).setLabel('Aprobar · Approve').setStyle(ButtonStyle.Success),
                new ButtonBuilder().setCustomId(`creator_reject:${interaction.user.id}`).setLabel('Rechazar · Reject').setStyle(ButtonStyle.Danger)
            );
            await reviewChannel.send({
                content: `Nueva solicitud Creator de <@${interaction.user.id}>`,
                embeds: [application],
                components: [reviewButtons],
                allowedMentions: { parse: [] }
            });
            return interaction.reply({ content: '✅ Tu solicitud se envió a revisión. Owner/Staff te avisará cuando haya una decisión. · Your application was sent for review.', ephemeral: true });
        }

        if (interaction.isButton() && (interaction.customId.startsWith('creator_accept:') || interaction.customId.startsWith('creator_reject:'))) {
            if (!interaction.guild || interaction.guild.id !== process.env.GUILD_ID || !isOwnerOrStaff(interaction)) {
                return interaction.reply({ content: 'Solo Owner o Staff del servidor oficial puede revisar solicitudes Creator.', ephemeral: true });
            }
            if (interaction.channel?.name !== '📨｜solicitudes-creator') {
                return interaction.reply({ content: 'Este control solo funciona en el canal privado de solicitudes.', ephemeral: true });
            }
            const [action, targetId] = interaction.customId.split(':');
            if (action === 'creator_reject') {
                await interaction.update({ content: `❌ Solicitud rechazada por ${interaction.user}.`, components: [] });
                const applicant = await client.users.fetch(targetId).catch(() => null);
                if (applicant) await applicant.send('Tu solicitud para el programa Creator de DrakoStore no fue aprobada esta vez.').catch(() => {});
                return;
            }
            const creatorRole = interaction.guild.roles.cache.find(role => ['🎥 Creator', 'Creator', 'Creador', '🎬 Creator'].includes(role.name));
            const applicantMember = await interaction.guild.members.fetch(targetId).catch(() => null);
            if (!creatorRole || !applicantMember || !creatorRole.editable) {
                return interaction.reply({ content: 'No pude asignar el rol Creator. Verifica que exista y que el rol del bot esté por encima.', ephemeral: true });
            }
            await applicantMember.roles.add(creatorRole, `Postulación Creator aprobada por ${interaction.user.tag}`);
            await interaction.update({ content: `✅ Solicitud aprobada por ${interaction.user}. Se asignó ${creatorRole} a <@${targetId}>.`, components: [] });
            await applicantMember.send('¡Tu postulación a Creator de DrakoStore fue aprobada! Ya tienes el rol 🎥 Creator.').catch(() => {});
            return;
        }

        if (interaction.isButton() && interaction.customId === 'info_payments') {
            const embed = new EmbedBuilder()
                .setColor(COLOR_GREEN)
                .setTitle('💳 Métodos de Pago y Precios')
                .setDescription(
                    `**Precios unificados (todos los juegos):**\n` +
                    `\`1 día  · day  \` **$1.50 USD**\n` +
                    `\`7 días · days \` **$6 USD** ⭐\n` +
                    `\`30 días · days\` **$12 USD**\n` +
                    `\`90 días · days\` **$25 USD**\n\n` +
                    `**Métodos aceptados en ticket:**\n` +
                    `• **Yape / Plin** (Perú - al instante)\n` +
                    `• **Binance Pay** (USDT sin comisión)\n` +
                    `• **Cripto / Transferencia**`
                );
            return interaction.reply({ embeds: [embed], ephemeral: true });
        }

        // --- BOTON: PRUEBA DIRECTA DESDE CANAL DE JUEGO ---
        if (interaction.isButton() && interaction.customId.startsWith('trial_direct_')) {
            await interaction.deferReply({ ephemeral: true });
            const gameKey = interaction.customId.replace('trial_direct_', '');
            return createTrialTicket(interaction, gameKey);
        }

        // --- BOTON: COMPRA DIRECTA DESDE CANAL DE JUEGO ---
        if (interaction.isButton() && interaction.customId.startsWith('buy_direct_')) {
            await interaction.deferReply({ ephemeral: true });
            const gameKey = interaction.customId.replace('buy_direct_', '');
            return createGeneralTicket(interaction, 'compra', gameKey);
        }

        // --- BOTON: MENU GENERAL DE PRUEBA GRATIS ---
        if (interaction.isButton() && interaction.customId === 'open_trial_menu') {
            const select = new StringSelectMenuBuilder()
                .setCustomId('select_trial_game')
                .setPlaceholder('Elige el juego para tu prueba de 24h')
                .addOptions(
                    Object.entries(GAMES).map(([value, g]) => ({
                        label: `${g.name} (${g.type})`,
                        value
                    }))
                );

            return interaction.reply({
                content: 'Selecciona el juego que deseas probar gratis por 1 día:',
                components: [new ActionRowBuilder().addComponents(select)],
                ephemeral: true
            });
        }

        if (interaction.isStringSelectMenu() && interaction.customId === 'select_trial_game') {
            await interaction.deferReply({ ephemeral: true });
            return createTrialTicket(interaction, interaction.values[0]);
        }

        // --- BOTON: TICKET COMPRA O SOPORTE GENERAL ---
        if (interaction.isButton() && interaction.customId === 'open_buy_ticket') {
            await interaction.deferReply({ ephemeral: true });
            return createGeneralTicket(interaction, 'compra');
        }

        if (interaction.isButton() && interaction.customId === 'open_support_ticket') {
            await interaction.deferReply({ ephemeral: true });
            return createGeneralTicket(interaction, 'soporte');
        }

        if (interaction.isButton() && interaction.customId === 'close_ticket') {
            if (!isOwnerOrStaff(interaction)) {
                return interaction.reply({ content: 'Solo Owner o Staff pueden cerrar tickets.', ephemeral: true });
            }
            await interaction.reply('Cerrando ticket en 5 segundos...');
            const trialClaim = await getPendingTrialByChannel(interaction.channel.id).catch(() => null);
            if (trialClaim) {
                await updateTrialClaim(trialClaim.id, { status: 'cancelled' }).catch(err => {
                    console.error('[TRIAL CLOSE ERROR]', err.message);
                });
            }
            setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
            return;
        }

        // --- STAFF: APROBAR Y GENERAR KEY 1 DIA ATOMICAMENTE EN SUPABASE ---
        if (interaction.isButton() && interaction.customId.startsWith('approve_trial_')) {
            if (!isOwnerOrStaff(interaction)) {
                return interaction.reply({ content: 'Solo Owner o Staff pueden aprobar pruebas.', ephemeral: true });
            }

            const [, , claimId, ticketChannelId] = interaction.customId.split('_');

            let lic;
            let loaderUrl;
            try {
                const claim = await getTrialClaimById(claimId);
                if (!claim) throw new Error('No se encontró la solicitud de prueba.');
                if (claim.status === 'pending') {
                    const applicant = await client.users.fetch(claim.discord_user_id);
                    const accountAgeError = getFreeTrialAccountAgeError(applicant);
                    if (accountAgeError) {
                        return interaction.reply({ content: accountAgeError, ephemeral: true });
                    }
                    loaderUrl = await getLoaderUrl(claim.game_key, interaction.guildId);
                }
                lic = await approveTrialClaim(claimId, interaction.user.id);
            } catch (err) {
                console.error('[APPROVE TRIAL ERROR]', err);
                return interaction.reply({
                    content: `❌ No se pudo validar o generar la key: \`${err.message}\``,
                    ephemeral: true
                });
            }

            if (lic.result_status === 'already_approved') {
                return interaction.update({
                    content: 'Esta solicitud ya había sido aprobada por otro administrador.',
                    components: []
                });
            }

            const user = await client.users.fetch(lic.discord_user_id);
            if (!loaderUrl) loaderUrl = await getLoaderUrl(lic.game_key, interaction.guildId);
            const dmEmbed = new EmbedBuilder()
                .setColor(COLOR_GREEN)
                .setTitle('🎁 Tu prueba de 1 Día Gratis fue aprobada')
                .setDescription(
                    `Gracias por suscribirte y apoyar a **DrakoStore**.\n\n` +
                    `**🎮 Juego:** ${GAMES[lic.game_key].name} (${GAMES[lic.game_key].type})\n` +
                    `**🔑 Tu Key (24 horas):**\n\`\`\`${lic.key}\`\`\`\n` +
                    `${loaderUrl ? `**📥 Descargar Loader:** ${loaderUrl}` : '**📥 Loader:** Descarga desactivada por Owner.'}\n\n` +
                    `Renueva desde **$1.50 USD** en ${WEB_URL}/juego?id=${lic.game_key}`
                )
                .setTimestamp();

            let dmSent = true;
            try {
                await user.send({
                    embeds: [dmEmbed],
                    components: getLoaderDownloadComponents(lic.game_key, loaderUrl)
                });
            } catch {
                dmSent = false;
            }

            await interaction.update({
                content: dmSent
                    ? `✅ Aprobado por ${interaction.user}. Key \`${lic.key}\` generada en Supabase y enviada al privado de <@${lic.discord_user_id}>.`
                    : `✅ Aprobado por ${interaction.user}. Key \`${lic.key}\` generada en Supabase y entregada en el ticket (el usuario tenía los DMs cerrados).`,
                components: []
            });

            const tCh = interaction.guild.channels.cache.get(ticketChannelId);
            if (tCh) {
                if (dmSent) {
                    await tCh.send(`¡Aprobado <@${lic.discord_user_id}>! Ya envié tu key de 24 horas y el link del loader por mensaje privado (DM). Este canal se cerrará en 10 segundos.`);
                    setTimeout(() => tCh.delete().catch(() => {}), 10000);
                } else {
                    await tCh.send({
                        content: `¡Aprobado <@${lic.discord_user_id}>! Como tienes los mensajes privados desactivados, te dejo tu key aquí:`,
                        embeds: [dmEmbed],
                        components: getLoaderDownloadComponents(lic.game_key, loaderUrl)
                    });
                }
            }
        }

        // --- STAFF: RECHAZAR ---
        if (interaction.isButton() && interaction.customId.startsWith('reject_trial_')) {
            if (!isOwnerOrStaff(interaction)) {
                return interaction.reply({ content: 'Solo Owner o Staff pueden rechazar pruebas.', ephemeral: true });
            }

            const [, , claimId, ticketChannelId] = interaction.customId.split('_');
            const claimRows = await supabaseRequest(`/rest/v1/trial_claims?id=eq.${encodeURIComponent(claimId)}&select=discord_user_id&limit=1`);
            const userId = claimRows?.[0]?.discord_user_id;
            if (!userId) return interaction.reply({ content: 'La solicitud ya no existe.', ephemeral: true });
            await updateTrialClaim(claimId, {
                status: 'rejected',
                moderator_id: interaction.user.id,
                rejection_reason: 'Captura rechazada por el staff',
                rejected_at: new Date().toISOString()
            });
            await interaction.update({ content: `❌ Rechazado por ${interaction.user}.`, components: [] });

            const tCh = interaction.guild.channels.cache.get(ticketChannelId);
            if (tCh) {
                await tCh.send(`<@${userId}>, tu captura no se pudo verificar. Asegúrate de mostrar que sigues la cuenta y diste like, y vuelve a subirla.`);
            }
        }
    } catch (err) {
        logSafeError('ERROR INTERACCION', err);
        if (interaction.isChatInputCommand() && interaction.isRepliable()) {
            const errorReply = { content: '❌ El comando encontró un error inesperado. El equipo quedó notificado; vuelve a intentarlo en un momento.' };
            try {
                if (interaction.deferred) {
                    await interaction.editReply(errorReply);
                } else if (!interaction.replied) {
                    await interaction.reply({ ...errorReply, ephemeral: true });
                }
            } catch (replyErr) {
                logSafeError('ERROR RESPUESTA COMANDO', replyErr);
            }
        }
    }
});

// ==================== 9. SINCRONIZACION INTELIGENTE (SETUP / UPDATE SIN DUPLICAR) ====================
async function ensureRole(guild, cfg, stats) {
    let role = guild.roles.cache.find(r => !r.managed && r.name === cfg.name);
    if (!role && cfg.legacyNames?.length) {
        const lowerLegacy = cfg.legacyNames.map(n => n.toLowerCase());
        role = guild.roles.cache.find(r => !r.managed && lowerLegacy.includes(r.name.toLowerCase()));
    }

    if (!role) {
        const createOpts = {
            name: cfg.name,
            color: cfg.color,
            hoist: cfg.hoist,
            mentionable: cfg.mentionable
        };
        if (cfg.permissions) createOpts.permissions = cfg.permissions;
        role = await guild.roles.create(createOpts).catch(() => null);
        if (role) stats.rolesCreated++;
    } else {
        if (role.editable) {
            const needsEdit =
                role.name !== cfg.name ||
                role.color !== cfg.color ||
                role.hoist !== cfg.hoist ||
                role.mentionable !== cfg.mentionable;

            if (needsEdit) {
                const editOpts = {
                    name: cfg.name,
                    color: cfg.color,
                    hoist: cfg.hoist,
                    mentionable: cfg.mentionable
                };
                if (cfg.permissions) editOpts.permissions = cfg.permissions;
                await role.edit(editOpts).catch(() => {});
            }
        }
        stats.rolesUpdated++;
    }
    return role;
}

function memberShouldHaveMiembroRole(member, guild, roles) {
    return member.id !== guild.ownerId &&
        ![roles.owner, roles.staff].some(role => role && member.roles.cache.has(role.id));
}

async function syncRoles(guild, stats) {
    await guild.roles.fetch();
    const roles = {};

    for (const cfg of ROLE_CONFIGS) {
        roles[cfg.key] = await ensureRole(guild, cfg, stats);
    }

    // Reordenar jerarquia de arriba hacia abajo: Owner > Staff > Creator > Partner > Bots > Clientes > Miembro
    await guild.roles.fetch();
    const botMaxPos = guild.members.me?.roles.highest?.position ?? 1;
    const orderedEditable = ROLE_CONFIGS
        .map(cfg => roles[cfg.key])
        .filter(r => r && r.editable && r.position < botMaxPos);

    if (orderedEditable.length > 0 && botMaxPos > 1) {
        const positionUpdates = orderedEditable.map((role, idx) => ({
            role: role.id,
            position: Math.max(1, botMaxPos - 1 - idx)
        }));
        await guild.roles.setPositions(positionUpdates).catch(() => {});
    }

    // Auto-asignar roles: Owner al dueno, Bots a bots, Miembro solo a humanos que no sean Owner/Staff
    await guild.members.fetch().catch(() => {});

    if (roles.owner && roles.owner.editable) {
        const ownerMember = guild.members.cache.get(guild.ownerId);
        if (ownerMember && !ownerMember.roles.cache.has(roles.owner.id)) {
            await ownerMember.roles.add(roles.owner).catch(() => {});
        }
    }

    for (const member of guild.members.cache.values()) {
        if (member.user.bot) {
            if (roles.bots && roles.bots.editable && !member.roles.cache.has(roles.bots.id)) {
                await member.roles.add(roles.bots).catch(() => {});
            }
        } else {
            if (!roles.miembro || !roles.miembro.editable) continue;
            if (!memberShouldHaveMiembroRole(member, guild, roles)) {
                if (member.roles.cache.has(roles.miembro.id)) {
                    await member.roles.remove(roles.miembro, 'Owner/Staff no debe tener el rol Miembro').catch(err => {
                        console.warn(`[ROLES] No se pudo quitar Miembro de ${member.user.tag}: ${err.message}`);
                    });
                }
            } else if (!member.roles.cache.has(roles.miembro.id)) {
                await member.roles.add(roles.miembro).catch(() => {});
            }
        }
    }

    return roles;
}

async function ensureCategory(guild, name, overwrites = null, stats, legacyNames = []) {
    let cat = guild.channels.cache.find(c => c.type === ChannelType.GuildCategory && c.name === name);
    if (!cat && legacyNames.length) {
        cat = guild.channels.cache.find(c => c.type === ChannelType.GuildCategory && legacyNames.includes(c.name));
    }
    if (!cat) {
        const opts = { name, type: ChannelType.GuildCategory };
        if (overwrites) opts.permissionOverwrites = overwrites;
        cat = await guild.channels.create(opts);
        stats.created++;
    } else {
        if (cat.name !== name) await cat.setName(name).catch(() => {});
        if (overwrites) await cat.permissionOverwrites.set(overwrites).catch(() => {});
        stats.updated++;
    }
    return cat;
}

async function ensureChannel(guild, name, type, parentId, { readOnly = false, topic = null, overwrites = null } = {}, stats) {
    let ch = guild.channels.cache.find(c => c.type === type && c.name === name);
    if (!ch && normalizeGameChannelName(name) !== name) {
        const stableName = normalizeGameChannelName(name);
        ch = guild.channels.cache.find(c =>
            c.type === type && normalizeGameChannelName(c.name) === stableName
        );
    }
    if (ch && normalizeGameChannelName(name) !== name) {
        const stableName = normalizeGameChannelName(name);
        const malformedDuplicates = guild.channels.cache.filter(c =>
            c.id !== ch.id && c.type === type &&
            /^(?:🟢|🟠|🔴)�｜/u.test(c.name) &&
            normalizeGameChannelName(c.name) === stableName
        );
        for (const duplicate of malformedDuplicates.values()) {
            try {
                await duplicate.delete('Remove malformed duplicate game status channel');
                console.log(`[STATUS] Canal duplicado malformado eliminado: ${duplicate.name}`);
            } catch (err) {
                console.warn(`[STATUS] No se pudo quitar el canal duplicado ${duplicate.name}: ${err.message}`);
            }
        }
    }

    if (!ch) {
        const opts = { name, type };
        if (parentId) opts.parent = parentId;
        if (topic && type === ChannelType.GuildText) opts.topic = topic;
        if (overwrites) opts.permissionOverwrites = overwrites;
        ch = await guild.channels.create(opts);
        stats.created++;
    } else {
        if (ch.name !== name) await ch.setName(name).catch(() => {});
        if (parentId && ch.parentId !== parentId) {
            await ch.setParent(parentId, { lockPermissions: false }).catch(() => {});
        }
        if (topic && type === ChannelType.GuildText && ch.topic !== topic) {
            await ch.setTopic(topic).catch(() => {});
        }
        if (overwrites) {
            await ch.permissionOverwrites.set(overwrites).catch(() => {});
        }
        stats.updated++;
    }

    if (readOnly && type === ChannelType.GuildText && !overwrites) {
        await ch.permissionOverwrites.edit(guild.id, { SendMessages: false }).catch(() => {});
    }

    return ch;
}

function gameChannelToken(value) {
    return String(value || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function ensureShopGameChannel(guild, categoryId, game, desiredName, stats) {
    const token = gameChannelToken(game.slug);
    const matches = [...guild.channels.cache.values()].filter(ch =>
        ch.type === ChannelType.GuildText &&
        ch.parentId === categoryId &&
        gameChannelToken(ch.name) === token
    );
    const channel = matches.find(ch => ch.name === desiredName) || matches[0] || null;

    for (const duplicate of matches) {
        if (duplicate.id === channel?.id) continue;
        try {
            await duplicate.delete(`Remove duplicate ${game.name} channel in shop`);
            stats.duplicatesRemoved = (stats.duplicatesRemoved || 0) + 1;
            console.log(`[SHOP DEDUPE] Eliminado canal duplicado de ${game.name}: ${duplicate.name} (${duplicate.id})`);
        } catch (err) {
            console.warn(`[SHOP DEDUPE] No se pudo eliminar ${duplicate.name} (${duplicate.id}): ${err.message}`);
        }
    }

    let result = channel;
    if (!result) {
        result = await guild.channels.create({
            name: desiredName,
            type: ChannelType.GuildText,
            parent: categoryId,
            topic: game.topic
        });
        stats.created++;
    } else {
        if (result.name !== desiredName) await result.setName(desiredName);
        if (result.parentId !== categoryId) await result.setParent(categoryId, { lockPermissions: false });
        if (result.topic !== game.topic) await result.setTopic(game.topic);
        stats.updated++;
    }
    await result.permissionOverwrites.edit(guild.id, { SendMessages: false }).catch(() => {});
    return result;
}

async function disableThreadCreation(guild) {
    await guild.channels.fetch();
    const supportedTypes = [
        ChannelType.GuildCategory,
        ChannelType.GuildText,
        ChannelType.GuildAnnouncement,
        ChannelType.GuildForum
    ];
    const threadPermissions = [
        PermissionFlagsBits.CreatePublicThreads,
        PermissionFlagsBits.CreatePrivateThreads
    ].filter(Boolean);

    for (const channel of guild.channels.cache.values()) {
        if (!supportedTypes.includes(channel.type)) continue;
        await channel.permissionOverwrites.edit(guild.id, {
            CreatePublicThreads: false,
            CreatePrivateThreads: false
        }).catch(err => console.warn(`[THREADS] No se pudieron bloquear hilos en ${channel.name}: ${err.message}`));

        for (const overwrite of channel.permissionOverwrites.cache.values()) {
            if (overwrite.id === guild.id) continue;
            if (!threadPermissions.some(permission => overwrite.allow.has(permission))) continue;
            await channel.permissionOverwrites.edit(overwrite.id, {
                CreatePublicThreads: false,
                CreatePrivateThreads: false
            }).catch(err => console.warn(`[THREADS] No se pudo quitar permiso de hilos en ${channel.name}: ${err.message}`));
        }
    }
}

const IS_COMPONENTS_V2 = 1 << 15; // 32768 - Discord Components V2

// Edita el mensaje existente del bot en el canal o envia uno nuevo si no existe
async function upsertBotMessage(channel, payload) {
    try {
        const messages = await channel.messages.fetch({ limit: 15 });
        const existing = messages.find(m => m.author.id === client.user.id);
        if (existing) {
            const wantsV2 = Boolean(payload.flags && (payload.flags & IS_COMPONENTS_V2));
            const isV2 = Boolean(existing.flags?.bitfield && (existing.flags.bitfield & IS_COMPONENTS_V2));
            if (wantsV2 !== isV2) {
                // Discord no permite cambiar de Embed clasico a Components V2 editando: reemplazamos el mensaje
                await existing.delete().catch(() => {});
                return channel.send(payload);
            }
            await existing.edit(payload);
            return existing;
        }
    } catch {}
    return channel.send(payload);
}

function buildGamePayload(key, g, gameStatus = { status: 'online', note: '', updated_at: null }) {
    const unixNow = Math.floor(Date.now() / 1000);
    const topBanner = validUrl(process.env[g.bannerEnv]);
    const menuImg = validUrl(process.env[g.menuEnv]);
    const status = GAME_STATUSES[gameStatus.status] || GAME_STATUSES.online;
    const updatedUnix = gameStatus.updated_at ? Math.floor(new Date(gameStatus.updated_at).getTime() / 1000) : unixNow;
    const safeNote = String(gameStatus.note || '').replace(/@/g, '@\u200b');
    const isAvailable = gameStatus.status === 'online';

    const containerItems = [];

    // 1) Banner/GIF superior dentro del mismo contenedor
    if (topBanner) {
        containerItems.push({
            type: 12, // MediaGallery
            items: [{ media: { url: topBanner } }]
        });
        containerItems.push({ type: 14, divider: true, spacing: 1 });
    }

    // 2) Titulo, descripcion y estado en vivo
    containerItems.push({
        type: 10, // TextDisplay
        content:
            `### ${status.emoji} DrakoStore · ${g.name}\n` +
            `${g.desc}\n` +
            `-# 🛡️ ${g.tagline}\n\n` +
            `${status.emoji} **${status.label}** · \`Windows · ${g.type}\` · 🔄 <t:${updatedUnix}:R>` +
            (safeNote ? `\n> ${safeNote}` : '')
    });

    containerItems.push({ type: 14, divider: true, spacing: 1 });

    // 3) Funciones resumidas
    containerItems.push({
        type: 10,
        content:
            `**✨ Funciones · Features**\n` +
            `${g.shortFeatures.join('\n')}`
    });

    containerItems.push({ type: 14, divider: true, spacing: 1 });

    // 4) Planes y precios
    containerItems.push({
        type: 10,
        content:
            `**💰 Planes · Plans**\n` +
            `\`1 día  · day  \` **$1.50 USD**\n` +
            `\`7 días · days \` **$6 USD** ⭐\n` +
            `\`30 días · days\` **$12 USD**\n` +
            `\`90 días · days\` **$25 USD**\n` +
            `🎁 **Prueba gratis 1 día · 1-day free trial**`
    });

    // 5) Captura del menu dentro del mismo contenedor
    if (menuImg) {
        containerItems.push({ type: 14, divider: true, spacing: 1 });
        containerItems.push({
            type: 12,
            items: [{ media: { url: menuImg } }]
        });
    }

    containerItems.push({ type: 14, divider: true, spacing: 1 });

    // 6) Botones interactivos DENTRO del contenedor
    containerItems.push({
        type: 1, // ActionRow
        components: [
            {
                type: 2,
                style: ButtonStyle.Success,
                custom_id: `buy_direct_${key}`,
                label: 'Comprar · Buy',
                emoji: { name: '🛒' },
                disabled: !isAvailable
            },
            {
                type: 2,
                style: ButtonStyle.Primary,
                custom_id: `trial_direct_${key}`,
                label: 'Prueba gratis · Free trial',
                emoji: { name: '🎁' },
                disabled: !isAvailable
            }
        ]
    });

    containerItems.push({
        type: 1, // ActionRow
        components: [
            {
                type: 2,
                style: ButtonStyle.Secondary,
                custom_id: `info_features_${key}`,
                label: 'Funciones · Features',
                emoji: { name: '📋' }
            },
            {
                type: 2,
                style: ButtonStyle.Secondary,
                custom_id: 'info_payments',
                label: 'Pagos · Payment',
                emoji: { name: '💳' }
            }
        ]
    });

    // 7) Footer compacto debajo de los botones (dentro de la tarjeta)
    containerItems.push({
        type: 10,
        content: `-# ⚡ ${g.type} (Windows) · 1 key = 1 PC · auto-updates · ${WEB_URL}/juego?id=${g.slug}`
    });

    return {
        flags: IS_COMPONENTS_V2,
        components: [
            {
                type: 17, // Container
                accent_color: status.color,
                components: containerItems
            }
        ]
    };
}

function buildStatusOverviewPayload(gameChannels, gameStatuses) {
    const entries = Object.entries(GAMES).map(([key, game]) => {
        const state = gameStatuses[key] || { status: 'online', note: '', updated_at: null };
        const appearance = GAME_STATUSES[state.status] || GAME_STATUSES.online;
        const channel = gameChannels[key];
        const note = String(state.note || '').replace(/@/g, '@\u200b');
        return { key, game, state, appearance, channel, note };
    });
    const overall = entries.some(entry => entry.state.status === 'outdated')
        ? GAME_STATUSES.outdated
        : entries.some(entry => entry.state.status === 'maintenance')
            ? GAME_STATUSES.maintenance
            : GAME_STATUSES.online;
    const unixNow = Math.floor(Date.now() / 1000);
    const pcRows = entries.filter(entry => entry.game.type === 'External').map(entry =>
        `${entry.appearance.emoji} **${entry.game.name}** — ${entry.channel || entry.game.channelName}` +
        (entry.note ? ` · ${entry.note}` : '')
    );
    const kernelRows = entries.filter(entry => entry.game.type === 'Kernel').map(entry =>
        `${entry.appearance.emoji} **${entry.game.name}** — ${entry.channel || entry.game.channelName}` +
        (entry.note ? ` · ${entry.note}` : '')
    );
    return {
        flags: IS_COMPONENTS_V2,
        components: [{
            type: 17,
            accent_color: overall.color,
            components: [
                ...(STATUS_BANNER_URL ? [
                    { type: 12, items: [{ media: { url: STATUS_BANNER_URL } }] },
                    { type: 14, divider: true, spacing: 1 }
                ] : []),
                { type: 10, content: `### ${overall.emoji} DrakoStore · Estado del servicio\n${overall.label}\n-# 🔄 Revisado <t:${unixNow}:R>` },
                { type: 14, divider: true, spacing: 1 },
                { type: 10, content: `**🖥️ PC · Externals (Windows)**\n${pcRows.join('\n')}` },
                { type: 14, divider: true, spacing: 1 },
                { type: 10, content: `**⚡ PC · Kernel (Windows)**\n${kernelRows.join('\n')}` },
                { type: 14, divider: true, spacing: 1 },
                { type: 10, content: `-# 🟢 En línea · 🟠 En mantenimiento · 🔴 Desactualizado · ${WEB_URL}` }
            ]
        }]
    };
}

function buildCreatorPanelPayload() {
    const bannerUrl = bundledAssetUrl('creator-banner.jpg');
    const components = [];
    if (bannerUrl) components.push({ type: 12, items: [{ media: { url: bannerUrl } }] });
    components.push(
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: '### 🎥 Creadores de contenido · Content creators\n¿Haces videos o streams? Muestra DrakoStore y gana más cuanto más ventas traigas.\nDo you make videos or streams? Show DrakoStore and earn more with every sale you bring.' },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: '**⚡ Cómo funciona · How it works**\n1. Postúlate con el botón de abajo. / Apply with the button below.\n2. Si te aprobamos, recibirás el rol **🎥 Creator** y tu enlace/código personal. / If approved, you receive the **🎥 Creator** role and your own link/code.\n3. Tu audiencia compra con descuento y cada venta válida sube tu nivel. / Your audience gets a discount and every valid sale levels you up.' },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: '**👑 Niveles · Levels**\n🎥 Creator al aprobar · on approval → **5% de descuento para tu audiencia**\n🥉 Bronze · **3 ventas** → **10%** + key gratis de **7 días**\n🥈 Silver · **6 ventas** → **15%** + key gratis de **30 días**\n🥇 Gold · **12 ventas** → **20%** + key gratis de **30 días**\n-# Los niveles cuentan ventas de los últimos 30 días; si bajan, baja el nivel. 30 días sin ventas puede retirar el rol.\n-# Levels count sales from the last 30 days; if they drop, your level drops. 30 days without sales may remove the role.' },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: '**✅ Requisitos · Requirements**\n• **500+ seguidores** y videos o streams recientes / **500+ followers** and recent videos or streams\n• Cuenta de Discord de **3 meses o más** / Discord account **3 months or older**\n• Haber probado o comprado un producto / Tried or bought one of our products\n• Un canal por persona: la key se gana con ventas, no al entrar / One channel per person: keys are earned through sales, not on approval' },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: '-# DrakoStore · Creator Program' },
        { type: 1, components: [{ type: 2, style: 1, label: '👑 Postularme · Apply', custom_id: 'creator_apply' }] }
    );
    return {
        flags: IS_COMPONENTS_V2,
        components: [{ type: 17, accent_color: 0xF39C12, components }]
    };
}

function buildPartnerPanelPayload() {
    const bannerUrl = bundledAssetUrl('partners-banner.jpg');
    const components = [];
    if (bannerUrl) components.push({ type: 12, items: [{ media: { url: bannerUrl } }] });
    components.push(
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: '### 💼 Proyectos personalizados · Your brand\nSoftware a medida para cualquier juego, bajo tu propia marca. / Custom projects for any game, under your own brand.' },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: '**🏷️ Qué recibes · What you get**\n• Loader con tu nombre, logo y colores: tus clientes ven tu marca. / A loader with your name, logo and colors: your customers see your brand.\n• Panel de licencias para crear keys, duración y precios a tu medida. / Your own license panel with custom keys, durations and prices.\n• Presencia de Discord personalizada y funciones acordadas en la propuesta. / Custom Discord presence and features agreed in your proposal.' },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: '**🛡️ Por qué trabajar con nosotros · Why work with us**\n• Actualizaciones del loader y soporte técnico incluidos según el proyecto. / Loader updates and technical support included as agreed.\n• Infraestructura de licencias y configuración gestionadas para ti. / License infrastructure and setup managed for you.\n• Te enviamos alcance, precio y plazo antes de empezar. / We send scope, price and timeline before work begins.' },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: '**🎮 Cualquier juego · Any game**\nCuéntanos el juego y la plataforma: evaluamos loaders, herramientas, overlays y bots compatibles. / Tell us the game and platform: we assess compatible loaders, tools, overlays and bots.' },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: '**⚡ Cómo empezar · How to start**\n1. Pulsa **Pedir proyecto** y cuéntanos qué necesitas. / Tap **Request project** and tell us what you need.\n2. Revisamos la solicitud y te enviamos una propuesta, precio y plazo por ticket. / We review it and send a proposal, price and timeline in a ticket.\n3. Tras tu confirmación, coordinamos logo, marca y entrega. / Once you confirm, we coordinate branding and delivery.' },
        { type: 14, divider: true, spacing: 1 },
        { type: 1, components: [{ type: 2, style: 1, label: '💼 Pedir proyecto · Request project', custom_id: 'partner_project_apply' }] }
    );
    return {
        flags: IS_COMPONENTS_V2,
        components: [{ type: 17, accent_color: 0xF39C12, components }]
    };
}

async function refreshStatusPanels(guild, gameStatuses, onlyGameKey = null) {
    await guild.channels.fetch();
    const gameChannels = {};
    const gamesToRefresh = onlyGameKey
        ? [[onlyGameKey, GAMES[onlyGameKey]]]
        : Object.entries(GAMES);
    for (const [key, game] of gamesToRefresh) {
        if (!game) continue;
        const state = gameStatuses[key] || { status: 'online', note: '' };
        const appearance = GAME_STATUSES[state.status] || GAME_STATUSES.online;
        const desiredName = setGameChannelStatusName(game.channelName, appearance.emoji);
        const stableName = normalizeGameChannelName(game.channelName);
        const channel = guild.channels.cache.find(ch =>
            ch.type === ChannelType.GuildText && ch.name === desiredName
        ) || guild.channels.cache.find(ch =>
            ch.type === ChannelType.GuildText &&
            normalizeGameChannelName(ch.name) === stableName
        );
        if (!channel) continue;
        if (channel.name !== desiredName) await channel.setName(desiredName);
        gameChannels[key] = channel;
        await upsertBotMessage(channel, buildGamePayload(key, game, state));
    }
    const statusChannel = guild.channels.cache.find(ch => ch.name === '📊｜status');
    if (statusChannel) {
        await upsertBotMessage(statusChannel, buildStatusOverviewPayload(gameChannels, gameStatuses));
    }
}

async function syncServer(guild) {
    await guild.channels.fetch();
    const stats = { created: 0, updated: 0, rolesCreated: 0, rolesUpdated: 0, duplicatesRemoved: 0 };

    const gameStatuses = await loadGameStatuses(guild.id);
    const roles = await syncRoles(guild, stats);

    // 1) CANAL DE VOZ 24/7 BLOQUEADO
    await ensureChannel(
        guild,
        VOICE_CHANNEL_NAME,
        ChannelType.GuildVoice,
        null,
        {
            overwrites: [
                {
                    id: guild.id,
                    allow: [PermissionFlagsBits.ViewChannel],
                    deny: [PermissionFlagsBits.Connect, PermissionFlagsBits.Speak]
                },
                {
                    id: client.user.id,
                    allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak]
                }
            ]
        },
        stats
    );

    // 2) INICIO · START
    const catStart = await ensureCategory(guild, '📌 INICIO · START', null, stats);
    await ensureChannel(guild, '👋｜welcome', ChannelType.GuildText, catStart.id, { readOnly: true, topic: 'Bienvenidas automáticas de DrakoStore' }, stats);
    const chStatus = await ensureChannel(guild, '📊｜status', ChannelType.GuildText, catStart.id, { readOnly: true, topic: 'Estado en vivo de todos los servicios' }, stats);
    const chBuy = await ensureChannel(guild, '💳｜how-to-buy', ChannelType.GuildText, catStart.id, { readOnly: true, topic: 'Precios unificados y métodos de pago' }, stats);
    const chVouches = await ensureChannel(guild, '⭐｜vouches', ChannelType.GuildText, catStart.id, { topic: 'Reseñas reales de clientes de DrakoStore' }, stats);
    const chGuide = await ensureChannel(guild, '📖｜guide', ChannelType.GuildText, catStart.id, { readOnly: true, topic: 'Instalación, problemas comunes y cómo pedir ayuda' }, stats);
    const chRules = await ensureChannel(guild, '📜｜rules', ChannelType.GuildText, catStart.id, { readOnly: true, topic: 'Reglas del servidor DrakoStore' }, stats);

    // 3) TIENDA · SHOP
    const catShop = await ensureCategory(guild, '🛒 TIENDA · SHOP', null, stats);
    const gameChannels = {};
    for (const [key, g] of Object.entries(GAMES)) {
        const state = gameStatuses[key] || { status: 'online', note: '' };
        const appearance = GAME_STATUSES[state.status] || GAME_STATUSES.online;
        const channelName = setGameChannelStatusName(g.channelName, appearance.emoji);
        const ch = await ensureShopGameChannel(guild, catShop.id, g, channelName, stats);
        gameChannels[key] = ch;
        await upsertBotMessage(ch, buildGamePayload(key, g, state));
    }

    // 3.1) FREE SOFTWARE: visible para la comunidad, escritura solo Owner/Staff
    const freeSoftwarePermissions = [
        {
            id: guild.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
            deny: [PermissionFlagsBits.SendMessages]
        },
        ...[roles.owner, roles.staff].filter(Boolean).map(role => ({
            id: role.id,
            allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.ReadMessageHistory,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.AttachFiles,
                PermissionFlagsBits.EmbedLinks
            ]
        })),
        {
            id: client.user.id,
            allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.ReadMessageHistory,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.AttachFiles,
                PermissionFlagsBits.EmbedLinks
            ]
        }
    ];
    const catFreeSoftware = await ensureCategory(
        guild,
        '💾 FREE SOFTWARE',
        freeSoftwarePermissions,
        stats
    );
    const shopChannelPositions = guild.channels.cache
        .filter(channel => channel.parentId === catShop.id)
        .map(channel => channel.position)
        .filter(Number.isInteger);
    const shopEndPosition = Math.max(catShop.position, ...shopChannelPositions);
    if (catFreeSoftware.position !== shopEndPosition + 1) {
        await catFreeSoftware.setPosition(shopEndPosition + 1).catch(err => {
            console.warn(`[FREE SOFTWARE] No se pudo colocar la categoría debajo de SHOP: ${err.message}`);
        });
    }
    await ensureChannel(
        guild,
        '🆓｜free-software',
        ChannelType.GuildText,
        catFreeSoftware.id,
        {
            topic: 'Publicaciones de software gratis. Solo Owner y Staff pueden escribir.',
            overwrites: freeSoftwarePermissions
        },
        stats
    );

    // 4) NOVEDADES · NEWS
    const catNews = await ensureCategory(guild, '📢 NOVEDADES · NEWS', null, stats);
    await ensureChannel(guild, '📢｜announcements', ChannelType.GuildText, catNews.id, { readOnly: true, topic: 'Anuncios oficiales de DrakoStore' }, stats);
    const chUpdates = await ensureChannel(guild, '🚀｜updates', ChannelType.GuildText, catNews.id, { readOnly: true, topic: 'Registro de actualizaciones y parches' }, stats);

    // 5) COMUNIDAD · COMMUNITY
    const catComm = await ensureCategory(guild, '💬 COMUNIDAD · COMMUNITY', null, stats);
    const chSupport = await ensureChannel(guild, '🎫｜support', ChannelType.GuildText, catComm.id, { readOnly: true, topic: 'Abre ticket de compra, soporte o reclama 1 día gratis' }, stats);
    await ensureChannel(guild, '💬｜general', ChannelType.GuildText, catComm.id, { topic: 'Chat general de la comunidad DrakoStore' }, stats);

    // 6) PARTNERS · CREATOR PROGRAM
    const catPartners = await ensureCategory(guild, '🤝 PARTNERS', null, stats);
    const creatorPanelPermissions = [
        { id: guild.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory], deny: [PermissionFlagsBits.SendMessages] },
        { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles] }
    ];
    const chCreators = await ensureChannel(
        guild,
        '🎥｜creators',
        ChannelType.GuildText,
        catPartners.id,
        { topic: 'Programa de creadores y formulario de postulación', overwrites: creatorPanelPermissions },
        stats
    );
    const chPartnerProjects = await ensureChannel(
        guild,
        '💼｜your-brand',
        ChannelType.GuildText,
        catPartners.id,
        { topic: 'Proyectos personalizados y solicitudes de marca propia', overwrites: creatorPanelPermissions },
        stats
    );
    const creatorReviewPermissions = [
        { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        ...[roles.owner, roles.staff].filter(Boolean).map(role => ({
            id: role.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.EmbedLinks]
        })),
        { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks] }
    ];
    const chCreatorApplications = await ensureChannel(
        guild,
        '📨｜solicitudes-creator',
        ChannelType.GuildText,
        catPartners.id,
        { topic: 'Solicitudes Creator visibles solo para Owner, Staff y el bot', overwrites: creatorReviewPermissions },
        stats
    );
    const partnerReviewPermissions = [
        { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        ...[roles.owner, roles.staff].filter(Boolean).map(role => ({
            id: role.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.EmbedLinks]
        })),
        { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks] }
    ];
    await ensureChannel(
        guild,
        '📨｜solicitudes-partners',
        ChannelType.GuildText,
        catPartners.id,
        { topic: 'Solicitudes de proyectos visibles solo para Owner, Staff y el bot', overwrites: partnerReviewPermissions },
        stats
    );
    await upsertBotMessage(chCreators, buildCreatorPanelPayload());
    await upsertBotMessage(chPartnerProjects, buildPartnerPanelPayload());

    // 7) OWNER · STAFF PRIVADO
    const staffChannelPermissions = [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.ManageChannels
    ];
    const staffOverwrites = [
        { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        ...[roles.owner, roles.staff].filter(Boolean).map(role => ({
            id: role.id,
            allow: staffChannelPermissions
        })),
        { id: client.user.id, allow: staffChannelPermissions }
    ];
    const catStaff = await ensureCategory(
        guild,
        STAFF_CATEGORY_NAME,
        staffOverwrites,
        stats,
        ['🔒 STAFF']
    );
    await ensureChannel(guild, 'staff-aprobaciones', ChannelType.GuildText, catStaff.id, { topic: 'Panel privado para aprobar capturas de 1 día gratis' }, stats);
    await ensureChannel(guild, '🤖｜bot-commands', ChannelType.GuildText, catStaff.id, { topic: 'Comandos privados: /darrol, /quitarrol, /genkey, /genkeycliente, /genkeyticket en tickets, /generarprueba, /update y /setstatus' }, stats);
    await ensureChannel(guild, '🚀｜staff-updates', ChannelType.GuildText, catStaff.id, { topic: 'Registro interno de cambios y despliegues' }, stats);

    // 8) CHAT PRIVADO PARA CLIENTES CON LICENCIA
    const clientChatPermissions = [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.AddReactions
    ];
    const clientChatOverwrites = [
        { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        ...[roles.owner, roles.staff, roles.clientes].filter(Boolean).map(role => ({
            id: role.id,
            allow: clientChatPermissions
        })),
        { id: client.user.id, allow: clientChatPermissions }
    ];
    const catClients = await ensureCategory(
        guild,
        '💎 CLIENTES',
        clientChatOverwrites,
        stats,
        ['🔐 CLIENTES']
    );
    await ensureChannel(
        guild,
        '💬｜chat-clientes',
        ChannelType.GuildText,
        catClients.id,
        {
            topic: 'Chat privado para miembros con el rol 💎 Clientes',
            overwrites: clientChatOverwrites
        },
        stats
    );

    await disableThreadCreation(guild);

    // ==================== ACTUALIZAR PANELES PRINCIPALES (COMPONENTS V2 UNIFICADO) ====================

    // A) PANEL DE ESTADO EN VIVO
    await upsertBotMessage(chStatus, buildStatusOverviewPayload(gameChannels, gameStatuses));

    // B) HOW TO BUY
    const buyItems = [];
    if (HOW_TO_BUY_BANNER_URL) {
        buyItems.push({ type: 12, items: [{ media: { url: HOW_TO_BUY_BANNER_URL } }] });
        buyItems.push({ type: 14, divider: true, spacing: 1 });
    }
    buyItems.push(
        {
            type: 10,
            content:
                `### 💳 Cómo comprar · How to buy\n` +
                `Precios unificados para todos los juegos en Windows.`
        },
        { type: 14, divider: true, spacing: 1 },
        {
            type: 10,
            content:
                `**💰 Planes · Plans**\n` +
                `\`1 día  · day  \` **$1.50 USD**\n` +
                `\`7 días · days \` **$6 USD** ⭐\n` +
                `\`30 días · days\` **$12 USD**\n` +
                `\`90 días · days\` **$25 USD**`
        },
        { type: 14, divider: true, spacing: 1 },
        {
            type: 10,
            content:
                `**💳 Métodos aceptados:** Yape · Plin · Binance Pay (USDT)\n` +
                `**📋 Paso a paso:** Entra al canal del juego o a ${chSupport}, abre tu ticket, envía el comprobante y recibe tu key al instante.`
        },
        { type: 14, divider: true, spacing: 1 },
        {
            type: 1,
            components: [
                {
                    type: 2,
                    style: ButtonStyle.Success,
                    custom_id: 'open_buy_ticket',
                    label: 'Ticket de Compra',
                    emoji: { name: '🛒' }
                },
                {
                    type: 2,
                    style: ButtonStyle.Primary,
                    custom_id: 'open_trial_menu',
                    label: 'Pedir 1 Día Gratis',
                    emoji: { name: '🎁' }
                }
            ]
        },
        {
            type: 10,
            content: `-# ⚡ Entrega inmediata · 1 key = 1 PC · ${WEB_URL}`
        }
    );
    await upsertBotMessage(chBuy, {
        flags: IS_COMPONENTS_V2,
        components: [{ type: 17, accent_color: COLOR_GREEN, components: buyItems }]
    });

    // C) GUIDE (ESTILO ZONA CLIENTES VIP)
    const guideItems = [];
    if (GUIDE_BANNER_URL) {
        guideItems.push({ type: 12, items: [{ media: { url: GUIDE_BANNER_URL } }] });
        guideItems.push({ type: 14, divider: true, spacing: 1 });
    }
    guideItems.push(
        {
            type: 10,
            content:
                `### 📖 Zona Clientes — Guía de Inicio\n` +
                `Gracias por confiar en **DrakoStore**. Aquí tienes todo para empezar en Windows, sea cual sea tu producto.`
        },
        { type: 14, divider: true, spacing: 1 },
        {
            type: 10,
            content:
                `🔑 **1 · Recibe tu key y el programa**\n` +
                `Cuando confirmamos tu pago (o aprobamos tu prueba de 1 día gratis), el bot te envía tu **key por mensaje privado (DM)**.\n` +
                `• Mantén abiertos los mensajes directos del servidor.\n` +
                `• Los días cuentan desde que activas la key por primera vez.`
        },
        { type: 14, divider: true, spacing: 1 },
        {
            type: 10,
            content:
                `💻 **2 · Instalación en Windows (External y Kernel)**\n` +
                `1. Descarga el loader oficial desde el enlace de tu ticket.\n` +
                `2. Clic derecho → **Ejecutar como administrador**.\n` +
                `3. Pega tu key. El loader valida la licencia, se actualiza solo y en los **Kernel** carga el driver automáticamente.\n` +
                `4. Pon el juego en **Ventana sin bordes** y presiona **INSERT** para abrir o cerrar el menú.`
        },
        { type: 14, divider: true, spacing: 1 },
        {
            type: 10,
            content:
                `🔄 **Actualizaciones**\n` +
                `Los programas se actualizan solos al abrirlos. Revisa siempre ${chStatus} y las novedades en ${chUpdates}.\n\n` +
                `🛠️ **Si algo no anda**\n` +
                `• Abre siempre el loader como **Administrador**.\n` +
                `• Agrega la carpeta del programa como exclusión en Windows Defender.\n` +
                `• Usa el juego en Ventana o Ventana sin bordes para ver el menú.\n` +
                `• **Kernel:** si el driver no carga, reinicia tu PC e inténtalo de nuevo.\n\n` +
                `🔒 **Tu key es personal:** \`1 key = 1 PC\`. No la compartas. Si cambias de equipo, abre un ticket de soporte abajo.\n` +
                `⭐ Cuéntanos tu experiencia en ${chVouches}.`
        },
        { type: 14, divider: true, spacing: 1 },
        {
            type: 1,
            components: [
                {
                    type: 2,
                    style: ButtonStyle.Secondary,
                    custom_id: 'open_support_ticket',
                    label: 'Ticket de Soporte',
                    emoji: { name: '🎫' }
                }
            ]
        },
        {
            type: 10,
            content: `-# DrakoStore • Customer Guide (Windows)`
        }
    );
    await upsertBotMessage(chGuide, {
        flags: IS_COMPONENTS_V2,
        components: [{ type: 17, accent_color: COLOR_GREEN, components: guideItems }]
    });

    // D) RULES
    const rulesItems = [];
    if (RULES_BANNER_URL) {
        rulesItems.push({ type: 12, items: [{ media: { url: RULES_BANNER_URL } }] });
        rulesItems.push({ type: 14, divider: true, spacing: 1 });
    }
    rulesItems.push(
        {
            type: 10,
            content: `### 📜 Reglas de DrakoStore`
        },
        { type: 14, divider: true, spacing: 1 },
        {
            type: 10,
            content:
                `1. **Respeto total** hacia miembros y staff.\n` +
                `2. **Prohibido enviar enlaces**, spam o publicidad externa.\n` +
                `3. La **prueba de 1 día gratis** es única por persona.\n` +
                `4. Todas las compras y soporte se atienden únicamente mediante **ticket**.`
        },
        { type: 14, divider: true, spacing: 1 },
        {
            type: 10,
            content: `-# El incumplimiento puede conllevar silencio o expulsión automática.`
        }
    );
    await upsertBotMessage(chRules, {
        flags: IS_COMPONENTS_V2,
        components: [{ type: 17, accent_color: COLOR_GREEN, components: rulesItems }]
    });

    // E) PANEL DE SOPORTE Y PRUEBA GRATIS
    const supportItems = [];
    if (BANNER_URL) {
        supportItems.push({ type: 12, items: [{ media: { url: BANNER_URL } }] });
        supportItems.push({ type: 14, divider: true, spacing: 1 });
    }
    supportItems.push(
        {
            type: 10,
            content:
                `### 🎫 Centro de Soporte, Compras y 1 Día Gratis\n` +
                `Selecciona el botón según lo que necesites y el bot creará tu canal privado al instante.`
        },
        { type: 14, divider: true, spacing: 1 },
        {
            type: 10,
            content:
                `🎁 **¿Quieres 1 Día Gratis?**\n` +
                `Presiona **Pedir 1 Día Gratis**, elige tu juego y sube tu captura siguiendo nuestras redes y dando like. Al aprobarse, **el bot te enviará la key por privado**.\n\n` +
                `🛒 **¿Listo para comprar?**\n` +
                `Presiona **Ticket de Compra** para pagar con Yape, Plin, Binance.\n\n` +
                `🛠️ **¿Necesitas ayuda técnica?**\n` +
                `Presiona **Soporte Técnico** y un administrador te asistirá.`
        },
        { type: 14, divider: true, spacing: 1 },
        {
            type: 1,
            components: [
                {
                    type: 2,
                    style: ButtonStyle.Success,
                    custom_id: 'open_trial_menu',
                    label: 'Pedir 1 Día Gratis',
                    emoji: { name: '🎁' }
                },
                {
                    type: 2,
                    style: ButtonStyle.Primary,
                    custom_id: 'open_buy_ticket',
                    label: 'Ticket de Compra',
                    emoji: { name: '🛒' }
                },
                {
                    type: 2,
                    style: ButtonStyle.Secondary,
                    custom_id: 'open_support_ticket',
                    label: 'Soporte Técnico',
                    emoji: { name: '🛠️' }
                }
            ]
        },
        {
            type: 10,
            content: `-# DrakoStore • Soporte en línea 24/7 · ${WEB_URL}`
        }
    );
    await upsertBotMessage(chSupport, {
        flags: IS_COMPONENTS_V2,
        components: [{ type: 17, accent_color: COLOR_GREEN, components: supportItems }]
    });

    return stats;
}

client.on('error', err => logSafeError('DISCORD CLIENT ERROR', err));
client.on('shardDisconnect', (event, shardId) => {
    console.warn(`[DISCORD GATEWAY] shard=${shardId} disconnected code=${event?.code ?? 'unknown'} reason=${event?.reason || 'none'}`);
});
client.on('shardReconnecting', shardId => console.warn(`[DISCORD GATEWAY] shard=${shardId} reconnecting`));
client.on('shardReady', shardId => console.log(`[DISCORD GATEWAY] shard=${shardId} ready`));
client.on('shardError', (err, shardId) => logSafeError(`DISCORD SHARD ERROR shard=${shardId}`, err));

console.log(`[DISCORD LOGIN] Iniciando cliente; token_configured=${Boolean(process.env.DISCORD_TOKEN)} guild_configured=${Boolean(process.env.GUILD_ID)}.`);
client.login(process.env.DISCORD_TOKEN).catch(err => {
    logSafeError('DISCORD LOGIN FAILED', err);
    process.exitCode = 1;
});
