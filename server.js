const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { TikTokLiveConnection, WebcastEvent } = require('tiktok-live-connector');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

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
            console.error(err);
            socket.emit('status', { ok: false, msg: 'Error: Stream offline' });
        }

        tiktokConnection.on(WebcastEvent.GIFT, (data) => {
            if (data.giftType === 1 && !data.repeatEnd) return;

            const user = data.user ? data.user : data;
            const gift = data.giftDetails ? data.giftDetails : (data.gift ? data.gift : data);

            let nickname = 'Viewer';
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

            let giftName = 'Gift';
            if (gift.giftName) giftName = gift.giftName;
            else if (gift.name) giftName = gift.name;
            else if (data.giftName) giftName = data.giftName;

            let diamondsPerGift = 1;
            if (gift.diamondCount) diamondsPerGift = gift.diamondCount;
            else if (data.diamondCount) diamondsPerGift = data.diamondCount;

            const count = data.repeatCount ? data.repeatCount : 1;
            const totalDiamonds = diamondsPerGift * count;

            io.emit('print-receipt', {
                nickname: nickname,
                avatar: avatar,
                giftName: giftName,
                count: count,
                diamonds: totalDiamonds
            });
        });

        tiktokConnection.on('disconnected', () => {
            socket.emit('status', { ok: false, msg: 'Stream ended' });
        });
    });
});

const PORT = process.env.PORT ? process.env.PORT : 3000;
server.listen(PORT, () => console.log('Server running on port ' + PORT));
