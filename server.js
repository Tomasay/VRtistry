'use strict';

const express = require('express');
const socketIO = require('socket.io');
const compress = require('compression');
const msgPack = require('socket.io-msgpack-parser');

const PORT = process.env.PORT || 3000;
const INDEX = '/index.html';

var app = express();

var connectedUsers = 0;

var activeUnityRoomCodes = {};

var roomsInGameInfo = {};

app.use(compress());

// One address for the whole site, so search engines index https://vrtistry.app and nothing
// else. www and plain http answer with a permanent redirect to the same path on that origin.
//
// Load-bearing details:
//   - The query string must survive: the headset's join links and cast-view QR code are
//     https://vrtistry.app/?partyCode=XXXX, and the client reads the code from the URL.
//   - Socket.IO is left alone. Its polling transport would not follow a redirect.
//   - Only vrtistry.app hosts are touched, so localhost and the herokuapp.com name behave
//     exactly as before. Heroku terminates TLS, so the original scheme is x-forwarded-proto.
const CANONICAL_HOST = 'vrtistry.app';

app.use((req, res, next) => {
    const host = (req.headers.host || '').toLowerCase().split(':')[0];
    if (host !== CANONICAL_HOST && host !== 'www.' + CANONICAL_HOST) return next();
    if (req.path.startsWith('/socket.io')) return next();

    const proto = (req.headers['x-forwarded-proto'] || '').split(',')[0].trim();

    // HSTS: once a browser has seen the site over https it never tries plain http again, so a
    // typed "vrtistry.app" skips the redirect hop. Browsers ignore this header over http.
    // No includeSubDomains: nothing has checked every other name under vrtistry.app serves https.
    if (proto !== 'http') res.set('Strict-Transport-Security', 'max-age=31536000');

    if (host === CANONICAL_HOST && proto !== 'http') return next();

    res.redirect(301, 'https://' + CANONICAL_HOST + req.originalUrl);
});

// Test deploys and retired pages stay reachable by URL but out of search results.
// robots.txt alone would stop crawling without removing anything already indexed.
const NOINDEX_PREFIXES = ['/Testing/', '/TestingToo/', '/old/', '/home/archive/'];

app.use((req, res, next) => {
    const path = req.path.endsWith('/') ? req.path : req.path + '/';
    if (NOINDEX_PREFIXES.some(prefix => path.startsWith(prefix))) {
        res.set('X-Robots-Tag', 'noindex');
    }
    next();
});

// The marketing pages' media, images and fonts are reused between visits for a day.
// Not longer: the trailer and screenshots are replaced under the same file names.
const CACHED_PREFIXES = ['/home/media/', '/home/img/', '/home/fonts/', '/press/img/', '/og/'];

app.use((req, res, next) => {
    if (CACHED_PREFIXES.some(prefix => req.path.startsWith(prefix))) {
        res.set('Cache-Control', 'public, max-age=86400');
    }
    next();
});

// Set correct headers for pre-compressed Unity build files so browsers decompress them.
//
// Both encodings are handled because the three deploys move independently: TestingToo is
// built with Brotli, the others may still be on Gzip. Whichever a build produces, the file
// extension says how it was compressed and this sets the matching header.
//
// Two things here are load-bearing and easy to break:
//   - Content-Encoding must be right or the player gets compressed bytes it cannot read.
//     The Unity build has decompressionFallback off, which is the fast, correct setting and
//     depends entirely on this header arriving intact. Anything in front of this server
//     (proxy, CDN) must not strip or rewrite it.
//   - Content-Type: application/wasm on the wasm is what lets the browser compile it while
//     it downloads instead of waiting for the whole file. Losing it costs seconds on a
//     phone with no visible error.
const ENCODINGS = [
    { suffix: '.br', encoding: 'br' },
    { suffix: '.gz', encoding: 'gzip' },
];

app.use((req, res, next) => {
    // Ignore any query string before matching on extension.
    const path = req.url.split('?')[0];

    for (const { suffix, encoding } of ENCODINGS) {
        if (!path.endsWith(suffix)) continue;

        const base = path.slice(0, -suffix.length);
        if (base.endsWith('.js')) {
            res.set('Content-Encoding', encoding);
            res.set('Content-Type', 'application/javascript');
        } else if (base.endsWith('.wasm')) {
            res.set('Content-Encoding', encoding);
            res.set('Content-Type', 'application/wasm');
        } else if (base.endsWith('.data')) {
            res.set('Content-Encoding', encoding);
            res.set('Content-Type', 'application/octet-stream');
        } else if (base.endsWith('.symbols.json')) {
            res.set('Content-Encoding', encoding);
            res.set('Content-Type', 'application/json');
        }
        break;
    }
    next();
});

app.use(express.static('assets'));

// Anything static didn't find gets a branded page pointing at the game, with a real 404 status
// so search engines drop the URL. A missing build file may already carry the Content-Encoding
// and Content-Type set above, which would garble the page, so those are cleared first.
app.use((req, res) => {
    res.removeHeader('Content-Encoding');
    res.removeHeader('Content-Type');
    res.status(404).sendFile('404.html', { root: __dirname + '/assets' });
});

var server = app.listen(PORT, function(){
    console.log(`Listening on ${PORT}`);
})

const io = socketIO(server, {
    allowEIO3: true,
    allowEIO4: true,
    serveClient: true,
    cors: {origin: "*"},
    parser: msgPack
});

io.on('connection', (socket) => {
  //...run when anyone connects to the server
  console.log('Client connected');
    
  socket.on('disconnect', () => { //When anyone disconnects from the server
      console.log('Client disconnected');
      io.emit('clientDisconnect', socket.id, socket.request.connection.remoteAddress);
      
      //If client was a Unity client, delete the stored passcode and reference
      if(activeUnityRoomCodes.hasOwnProperty(socket.id)){
          delete activeUnityRoomCodes[socket.id];
      }
  });
    
  socket.on("unityJoinRoom", (code) => { //Unity creates and connects to a room with a given passcode
      //TODO: check if code is already being used
      activeUnityRoomCodes[socket.id] = code;
      roomsInGameInfo[socket.id] = false;
      socket.join(code);
    });
    
  socket.on("joinRoom", (code, name) => { //Mobile client attempts to join room
      if(Object.values(activeUnityRoomCodes).includes(code)){
          if(roomsInGameInfo[code] == true){
              io.to(socket.id).emit('joinedRoom', false, 'Game is in play');
          }
          else{
              console.log("joining room: " + code);
              socket.join(code);
              io.to(code).emit('connectToHost', socket.id, socket.request.connection.remoteAddress, name);
              io.to(socket.id).emit('joinedRoom', true, '');
          }
      }
      else{
          io.to(socket.id).emit('joinedRoom', false, 'Party code is invalid');
      }
    });
    
    socket.on("assignPlayerByteIDServer", (id, byteID) => { //Assigning player's byte ID to them
        let clientRoom = Array.from(socket.rooms.values())[1];
        io.to(clientRoom).emit('assignPlayerByteIDClient', id, byteID);
    });
    
    socket.on("playerInfoFromHost", (id, players) => { //Relaying info of current players in room to be spawned when a player joins
        io.to(id).emit('playerInfoToClient', socket.id, players);
    });
    
    socket.on("syncPlayerPosFromHost", (id, x, y, z, lerp) => { //Relaying player pos to sync with client
        let clientRoom = Array.from(socket.rooms.values())[1];
        io.to(clientRoom).emit('syncPlayerPosToClient', id, x, y, z, lerp);
    });
    
    socket.on("requestPlayerPosFromClient", (id) => { //Relaying player pos to sync with client
        let clientRoom = Array.from(socket.rooms.values())[1];
        io.to(clientRoom).emit('requestPlayerPosToHost', id);
    });
    
    socket.on("syncCustomizationsFromClient", (color, headShape, height, hatIndex) => {
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
        io.to(clientRoom).emit('syncCustomizationsFromServer', socket.id, color, headShape, height, hatIndex);
      }
    });
    
    socket.on("syncCustomizationsFromClientDebug", (id, color, headShape, height, hatIndex) => {
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
        io.to(clientRoom).emit('syncCustomizationsFromServer', id, color, headShape, height, hatIndex);
      }
    });
    
    socket.on("IS", (input) => { //Input data is sent to Unity
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
        io.to(clientRoom).emit('IC', input);
      }
    });
    
    socket.on("inputDebug", (input) => { //Input data is sent to Unity
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
        io.to(clientRoom).emit('IC', input);
      }
    });
    
    socket.on("XS", (input) => { //Input data received from Unity host
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
          //Relay to clients
          io.to(clientRoom).emit('XC', input);
      }
    });
    
    socket.on("ObjectDataToServer", (data) => { //Object data received from Unity host
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
          //Relay to clients
          io.to(clientRoom).emit('ObjectDataToClient', data);
      }
    });
    
    socket.on("MethodCallToServer", (methodName, methodData) => { //Method name received from Unity host, to be called on client side
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
          //Relay to clients
          io.to(clientRoom).emit('MethodCallToClient', methodName, methodData);
      }
    });
    
    socket.on("MethodCallToServerByte", (methodName, methodData) => { //Method name received from Unity host, to be called on client side
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
          //Relay to clients
          io.to(clientRoom).emit('MethodCallToClientByte', methodName, methodData);
      }
    });
    
    socket.on("MethodCallToServerByteArray", (methodName, methodData) => { //Method name received from Unity host, to be called on client side
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
          //Relay to clients
          io.to(clientRoom).emit('MethodCallToClientByteArray', methodName, methodData);
      }
    });
    
    socket.on("InfoFromPlayer", (info) => { //Method name received from Unity host, to be called on client side
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
          //Relay to XR player
          io.to(clientRoom).emit('InfoToXR', info, socket.id);
      }
    });

    socket.on("minigameStarted", (code, name) => {
      io.in(code).emit('minigameStart', name);
        
        console.log("Scene name: " + name);
        
        roomsInGameInfo[code] = true;
    });
    
    socket.on("setIsGameInPlay", (code, isInPlay) => {
        roomsInGameInfo[code] = isInPlay;
    });

    socket.on("ReadyUp", (id) => {
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
        io.to(clientRoom).emit('readyUp', id);
      }
    });
    
    socket.on("ReadyUpDebug", (id) => {
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
        io.to(clientRoom).emit('readyUp', id);
      }
    });
    
    socket.on("ReadyUpVR", () => {
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
        io.to(clientRoom).emit('readyUpVR');
      }
    });

    socket.on("Action", (id) => {
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
        io.to(clientRoom).emit('action', id);
      }
    });
    
    socket.on("gameStateFromHost", (state) => {
      let clientRoom = Array.from(socket.rooms.values())[1];
      if(clientRoom != undefined){
        io.to(clientRoom).emit('gameStateToClient', state);
      }
    });
    
    io.of("/").adapter.on("leave-room", (room, id) => { //Anyone leaves a room
      console.log(`socket ${id} has left room ${room} ` + 'with IP: ' + io.sockets.sockets.get(id).request.connection.remoteAddress);
      io.to(room).emit('disconnectToUnity', id, io.sockets.sockets.get(id).request.connection.remoteAddress);
    });
    
    socket.on('connection', function connection(ws, req) {
        const ip = req.headers['x-forwarded-for'].split(/\s*,\s*/)[0];
        console.log('Client connected with IP: ' + ip);
    });

  socket.on("unityCloseRoom", (code) => {
      io.in(code).emit("roomClosed"); //Tell everyone in the room that it closed
    });
    
  socket.on("ping", (cb) => {
    if (typeof cb === "function")
      cb();
  });
    
    socket.on('VideoData', (data) => {
        let clientRoom = Array.from(socket.rooms.values())[1];
        if(clientRoom != undefined){
            io.to(clientRoom).emit('ReceivedData', data);
        }
    });
    
});

function removeUnityRoomCode(code){
    io.emit('fromServer', 'removing unity code');
    var index = activeUnityRoomCodes.indexOf(code);
    if (index > -1) {
      activeUnityRoomCodes.splice(index, 1);
    }
}