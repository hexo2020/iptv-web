/**
 * IPTV 直播网页 - 主逻辑
 * 支持 HLS (m3u8) 和 DASH (mpd) 自动切换
 */

// ============ 状态 ============
const state = {
    channels: [],          // {name, url, logo, group, tvgId}
    currentPlayer: null,   // Hls.js / dash.js / native
    currentChannel: null,
    categories: new Set()
};

// ============ m3u 解析 ============
function parseM3U(text) {
    const lines = text.split(/\r?\n/);
    const channels = [];
    let current = null;

    for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;

        if (line.startsWith('#EXTM3U')) continue;

        if (line.startsWith('#EXTINF')) {
            // 解析 #EXTINF:-1 tvg-id="..." tvg-name="..." tvg-logo="..." group-title="...", 频道名
            const tvgIdMatch = line.match(/tvg-id="([^"]*)"/);
            const tvgNameMatch = line.match(/tvg-name="([^"]*)"/);
            const logoMatch = line.match(/tvg-logo="([^"]*)"/);
            const groupMatch = line.match(/group-title="([^"]*)"/);

            // 频道名在最后一个逗号之后
            const name = line.split(',').pop().trim();

            current = {
                name: tvgNameMatch?.[1] || name,
                url: '',
                logo: logoMatch?.[1] || '',
                group: groupMatch?.[1] || '其他',
                tvgId: tvgIdMatch?.[1] || ''
            };
        } else if (line.startsWith('#') || line.startsWith('http') === false) {
            // 跳过其他元信息
        } else {
            // URL 行
            if (current) {
                current.url = line;
                channels.push(current);
                current = null;
            }
        }
    }
    return channels;
}

// ============ 源加载 ============
async function loadSource(url) {
    const status = document.getElementById('sourceStatus');
    status.textContent = '正在加载…';
    status.className = 'source-status loading';

    try {
        // 用 no-cors 拿不到内容，但 m3u 是公开的，应该 OK
        const resp = await fetch(url, { mode: 'cors' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const text = await resp.text();
        state.channels = parseM3U(text);
        state.categories = new Set(state.channels.map(c => c.group));
        renderCategories();
        status.textContent = `已加载 ${state.channels.length} 个频道 · ${state.categories.size} 个分类`;
        status.className = 'source-status success';
        document.getElementById('loadModal').hidden = true;
    } catch (e) {
        status.textContent = `加载失败: ${e.message}`;
        status.className = 'source-status error';
        console.error('源加载失败:', e);
    }
}

// ============ 渲染 ============
function renderCategories() {
    const container = document.getElementById('categories');
    container.innerHTML = '';

    if (state.channels.length === 0) {
        container.innerHTML = '<div class="empty-hint">无频道数据</div>';
        return;
    }

    // 按分类分组
    const grouped = {};
    state.channels.forEach(ch => {
        if (!grouped[ch.group]) grouped[ch.group] = [];
        grouped[ch.group].push(ch);
    });

    // 排序：央视/卫视优先，其他按字母
    const sortedGroups = Object.keys(grouped).sort((a, b) => {
        const priority = ['央视', '卫视频道', '卫视', 'CCTV', '卫视高清', 'New TV', 'NewTV', 'SiTV', 'iHOT', '地方频道', '地方台', 'China', 'Hong Kong', 'Taiwan'];
        const ai = priority.findIndex(p => a.toLowerCase().includes(p.toLowerCase()));
        const bi = priority.findIndex(p => b.toLowerCase().includes(p.toLowerCase()));
        if (ai >= 0 && bi < 0) return -1;
        if (ai < 0 && bi >= 0) return 1;
        if (ai >= 0 && bi >= 0) return ai - bi;
        return a.localeCompare(b, 'zh-CN');
    });

    for (const group of sortedGroups) {
        const item = document.createElement('div');
        item.className = 'category';

        const header = document.createElement('div');
        header.className = 'category-header';
        header.innerHTML = `
            <span class="cat-name">${escapeHtml(group)}</span>
            <span class="cat-count">${grouped[group].length}</span>
            <span class="cat-toggle">▾</span>
        `;
        header.addEventListener('click', () => {
            item.classList.toggle('collapsed');
        });

        const list = document.createElement('div');
        list.className = 'channel-list';

        // 每个分类内频道按名字排序
        const sortedChannels = grouped[group].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
        for (const ch of sortedChannels) {
            const ch_el = document.createElement('div');
            ch_el.className = 'channel';
            ch_el.dataset.name = ch.name.toLowerCase();
            ch_el.innerHTML = `
                ${ch.logo ? `<img class="ch-logo" src="${escapeHtml(ch.logo)}" onerror="this.style.display='none'" alt="">` : ''}
                <span class="ch-name">${escapeHtml(ch.name)}</span>
            `;
            ch_el.addEventListener('click', () => playChannel(ch));
            list.appendChild(ch_el);
        }

        item.appendChild(header);
        item.appendChild(list);
        container.appendChild(item);
    }
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, m => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
}

// ============ 搜索 ============
function setupSearch() {
    const input = document.getElementById('search');
    input.addEventListener('input', () => {
        const q = input.value.trim().toLowerCase();
        document.querySelectorAll('.channel').forEach(el => {
            const name = el.dataset.name;
            el.style.display = (!q || name.includes(q)) ? '' : 'none';
        });
        // 自动展开有匹配的分类
        document.querySelectorAll('.category').forEach(cat => {
            const hasMatch = Array.from(cat.querySelectorAll('.channel'))
                .some(el => el.style.display !== 'none');
            if (hasMatch && q) cat.classList.remove('collapsed');
        });
    });
}

// ============ 播放 ============
function playChannel(channel) {
    const video = document.getElementById('player');
    const overlay = document.getElementById('playerOverlay');
    overlay.style.display = 'none';

    // 清理旧播放器
    if (state.currentPlayer) {
        try {
            if (state.currentPlayer.destroy) state.currentPlayer.destroy();
        } catch (e) {}
        state.currentPlayer = null;
    }
    video.pause();
    video.removeAttribute('src');
    video.load();

    state.currentChannel = channel;

    // 顶栏信息
    document.getElementById('nowPlaying').innerHTML = `
        <div class="np-title">${escapeHtml(channel.name)}</div>
        <div class="np-meta">${escapeHtml(channel.group)} · ${escapeHtml(channel.url)}</div>
    `;

    // 标记当前播放
    document.querySelectorAll('.channel').forEach(el => el.classList.remove('playing'));
    const matchEl = Array.from(document.querySelectorAll('.channel'))
        .find(el => el.querySelector('.ch-name')?.textContent === channel.name);
    if (matchEl) matchEl.classList.add('playing');

    const url = channel.url;
    const isHls = /\.m3u8(\?|$)/i.test(url);
    const isDash = /\.mpd(\?|$)/i.test(url);

    try {
        if (isHls && Hls.isSupported()) {
            // Chrome / Firefox 用 HLS.js
            const hls = new Hls({ enableWorker: true, lowLatencyMode: true });
            hls.loadSource(url);
            hls.attachMedia(video);
            hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
            hls.on(Hls.Events.ERROR, (e, data) => {
                if (data.fatal) console.error('HLS 错误:', data);
            });
            state.currentPlayer = hls;
        } else if (isHls && video.canPlayType('application/vnd.apple.mpegurl')) {
            // Safari 原生支持
            video.src = url;
            video.play().catch(() => {});
        } else if (isDash && window.dashjs) {
            const player = dashjs.MediaPlayer().create();
            player.initialize(video, url, true);
            state.currentPlayer = player;
        } else {
            // 其他格式直接试
            video.src = url;
            video.play().catch(() => {});
        }
    } catch (e) {
        console.error('播放失败:', e);
        document.getElementById('nowPlaying').innerHTML = `
            <div class="np-title">${escapeHtml(channel.name)}</div>
            <div class="np-meta error">播放失败: ${e.message}</div>
        `;
    }
}

// ============ 弹窗 ============
function setupModal() {
    const modal = document.getElementById('loadModal');
    document.getElementById('loadSourceBtn').addEventListener('click', () => modal.hidden = false);
    document.getElementById('closeModal').addEventListener('click', () => modal.hidden = true);
    modal.addEventListener('click', e => {
        if (e.target === modal) modal.hidden = true;
    });

    // 内置源点击
    document.querySelectorAll('.source-item').forEach(item => {
        item.addEventListener('click', () => loadSource(item.dataset.url));
    });

    // 自定义 URL
    document.getElementById('loadCustomBtn').addEventListener('click', () => {
        const url = document.getElementById('customUrl').value.trim();
        if (url) loadSource(url);
    });
    document.getElementById('customUrl').addEventListener('keydown', e => {
        if (e.key === 'Enter') document.getElementById('loadCustomBtn').click();
    });

    // 单条流测试 chip
    document.querySelectorAll('.chip[data-single]').forEach(chip => {
        chip.addEventListener('click', () => {
            const url = chip.dataset.single;
            const name = chip.textContent.trim();
            // 构造伪频道对象直接播放
            const fakeChannel = { name, url, group: '测试流', logo: '' };
            state.channels = [fakeChannel];
            state.categories = new Set(['测试流']);
            renderCategories();
            document.getElementById('loadModal').hidden = true;
            document.getElementById('sourceStatus').textContent = `已选单条流: ${name}`;
            document.getElementById('sourceStatus').className = 'source-status success';
            playChannel(fakeChannel);
        });
    });
}

// ============ 启动 ============
document.addEventListener('DOMContentLoaded', () => {
    setupModal();
    setupSearch();
    document.getElementById('reloadBtn').addEventListener('click', () => {
        if (state.currentChannel) playChannel(state.currentChannel);
        else location.reload();
    });
});
