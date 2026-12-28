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

            const count = data.repeatCount || 1;
            const totalDiamonds = (data.diamondCount || 1) * count;

            io.emit('print-receipt', {
                nickname: data.nickname || data.uniqueId,
                avatar: data.profilePictureUrl,
                giftName: data.giftName,
                giftIcon: data.giftPictureUrl,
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
