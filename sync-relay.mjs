import { WebSocketServer } from 'ws'

const port = Number(process.env.PORT) || 8787
const rooms = new Map()

const roomFor = (session) => {
  let room = rooms.get(session)
  if (!room) {
    room = { master: null, followers: new Map(), score: null, state: null }
    rooms.set(session, room)
  }
  return room
}

const send = (socket, message) => {
  if (socket && socket.readyState === 1) {
    socket.send(JSON.stringify(message))
  }
}

const leave = (socket) => {
  if (!socket.session) return
  const room = rooms.get(socket.session)
  socket.session = null
  if (!room) return
  if (room.master === socket) room.master = null
  if (socket.id) room.followers.delete(socket.id)
}

const server = new WebSocketServer({
  port,
  host: '0.0.0.0',
  maxPayload: 32 * 1024 * 1024
})

server.on('connection', (socket) => {
  socket.role = null
  socket.session = null
  socket.id = null

  socket.on('message', (data) => {
    let message
    try {
      message = JSON.parse(data.toString())
    } catch {
      return
    }

    if (message.type === 'join') {
      const session = String(message.session || '').trim()
      if (!session) return
      leave(socket)
      socket.role = message.role === 'master' ? 'master' : 'follower'
      socket.session = session
      socket.id = String(message.id || Math.random().toString(36).slice(2))
      const room = roomFor(session)
      if (socket.role === 'master') {
        if (room.master && room.master !== socket) room.master.close()
        room.master = socket
        console.log(`master nella sessione ${session}`)
      } else {
        room.followers.set(socket.id, socket)
        if (room.score) send(socket, room.score)
        if (room.state) send(socket, room.state)
        console.log(`follower nella sessione ${session}`)
      }
      return
    }

    const room = socket.session ? rooms.get(socket.session) : null
    if (!room) return

    if (message.type === 'score' && socket.role === 'master') {
      room.score = message
      for (const follower of room.followers.values()) send(follower, message)
    } else if (message.type === 'state' && socket.role === 'master') {
      room.state = message
      for (const follower of room.followers.values()) send(follower, message)
    } else if (message.type === 'ping' && socket.role === 'follower') {
      send(room.master, { ...message, from: socket.id })
    } else if (message.type === 'pong' && socket.role === 'master') {
      send(room.followers.get(message.to), message)
    }
  })

  socket.on('close', () => leave(socket))
})

server.on('listening', () => {
  console.log(`Relay EasyScore in ascolto su ws://0.0.0.0:${port}`)
})
