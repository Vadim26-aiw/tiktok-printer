const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { TikTokLiveConnection, WebcastEvent } = require('tiktok-live-connector');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

app.get('/icon.png', (req, res) => {
    const zlib = require('zlib');
    const w = 512, h = 512;
    const raw = Buffer.alloc((w * 3 + 1) * h);
    for (let y = 0; y < h; y++) {
        raw[y * (w * 3 + 1)] = 0;
        for (let x = 0; x < w; x++) {
            const i = y * (w * 3 + 1) + 1 + x * 3;
            raw[i] = 254; raw[i + 1] = 44; raw[i + 2] = 85;
        }
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
    const chunk = (type, data) => {
        const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
        const body = Buffer.concat([Buffer.from(type), data]);
        let crc = 0xffffffff;
        for (const b of body) {
            crc ^= b;
            for (let k = 0; k < 8; k++) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
        }
        const cBuf = Buffer.alloc(4); cBuf.writeInt32BE((crc ^ 0xffffffff) | 0, 0);
        return Buffer.concat([len, body, cBuf]);
    };
    const png = Buffer.concat([
        Buffer.from([137,80,78,71,13,10,26,10]),
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(raw)),
        chunk('IEND', Buffer.alloc(0))
    ]);
    res.set('Content-Type', 'image/png').send(png);
});

function extractUser(data) {
    const user = data.user ? data.user : data;
    let nickname = 'Глядач';
    if (user.nickname) nickname = user.nickname;
    else if (user.uniqueId) nickname = user.uniqueId;
    else if (data.nickname) nickname = data.nickname;
    else if (data.uniqueId) nickname = data.uniqueId;

    let avatar = '';
    if (user.profilePicture && Array.isArray(user.profilePicture.urls) && user.profilePicture.urls.length > 0) {
        avatar = user.profilePicture.urls[0];
    } else if (user.profilePicture && Array.isArray(user.profilePicture.url) && user.profilePicture.url.length > 0) {
        avatar = user.profilePicture.url[0];
    } else if (user.avatarThumb && Array.isArray(user.avatarThumb.urlList) && user.avatarThumb.urlList.length > 0) {
        avatar = user.avatarThumb.urlList[0];
    } else if (user.profilePictureUrl) {
        avatar = user.profilePictureUrl;
    } else if (data.profilePictureUrl) {
        avatar = data.profilePictureUrl;
    }
    return { nickname: nickname, avatar: avatar };
}

let tiktokConnection = null;

io.on('connection', (socket) => {
    socket.on('connect-tiktok', async (username) => {
        const cleanUser = username.replace('@', '').trim();
        if (!cleanUser) return;

        if (tiktokConnection) {
            try { tiktokConnection.disconnect(); } catch (e) {}
        }

        tiktokConnection = new TikTokLiveConnection(cleanUser, {
            processInitialData: false,
            enableExtendedGiftInfo: true
        });

        try {
            await tiktokConnection.connect();
            socket.emit('status', { ok: true, msg: 'Connected to @' + cleanUser });
        } catch (err) {
            socket.emit('status', { ok: false, msg: 'Error: ' + (err.message || 'Stream offline') });
        }

        tiktokConnection.on(WebcastEvent.GIFT, (data) => {
            if (data.giftType === 1 && !data.repeatEnd) return;
            const u = extractUser(data);
            const gift = data.giftDetails ? data.giftDetails : (data.gift ? data.gift : data);

            let giftName = 'Подарунок';
            if (gift.giftName) giftName = gift.giftName;
            else if (gift.name) giftName = gift.name;
            else if (data.giftName) giftName = data.giftName;
let diamondsPerGift = 1;
            if (gift.diamondCount) diamondsPerGift = gift.diamondCount;
            else if (data.diamondCount) diamondsPerGift = data.diamondCount;

            const count = data.repeatCount ? data.repeatCount : 1;
            const totalDiamonds = diamondsPerGift * count;

            io.emit('print-receipt', {
                nickname: u.nickname,
                avatar: u.avatar,
                giftName: giftName,
                count: count,
                diamonds: totalDiamonds,
                type: 'gift'
            });
        });

        tiktokConnection.on(WebcastEvent.LIKE, (data) => {
            const u = extractUser(data);
            const likeCount = data.likeCount ? data.likeCount : 1;
            io.emit('tiktok-like', {
                nickname: u.nickname,
                avatar: u.avatar,
                count: likeCount
            });
        });

        tiktokConnection.on(WebcastEvent.CHAT, (data) => {
            const u = extractUser(data);
            const text = data.comment ? data.comment : '';
            if (!text) return;
            io.emit('tiktok-chat', {
                nickname: u.nickname,
                avatar: u.avatar,
                text: text
            });
        });

        tiktokConnection.on('disconnected', () => {
            socket.emit('status', { ok: false, msg: 'Stream ended' });
        });
    });
});

const PORT = process.env.PORT ? process.env.PORT : 3000;
server.listen(PORT, () => console.log('Server running on port ' + PORT));
