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
            socket.emit('status', { ok: false, msg: 'Error: ' + (err.message || 'Stream offline') });
        }

        tiktokConnection.on(WebcastEvent.GIFT, (data) => {
            if (data.giftType === 1 && !data.repeatEnd) return;

            const user = data.user || data;
            const gift = data.giftDetails  data.gift  data;

            const nickname = user.nickname  user.uniqueId  data.nickname  data.uniqueId  'Глядач';
            let avatar = '';
            if (user.profilePicture && Array.isArray(user.profilePicture.url)) {
                avatar = user.profilePicture.url[0];
            } else {
                avatar = user.profilePictureUrl  data.profilePictureUrl  '';
            }

            const giftName = gift.giftName  gift.name  data.giftName || 'Подарунок';
            const diamondsPerGift = gift.diamondCount  data.diamondCount  1;
            const count = data.repeatCount || 1;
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

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Server running on port ' + PORT));
