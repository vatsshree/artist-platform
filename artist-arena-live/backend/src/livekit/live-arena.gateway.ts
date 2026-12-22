import { WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { Server } from "socket.io";

@WebSocketGateway({
  namespace: "/live-arena",
  cors: {
    origin: (origin, callback) => {
      const origins = (process.env.FRONTEND_URL ?? "http://localhost:3002")
        .split(",")
        .map((allowedOrigin) => allowedOrigin.trim())
        .filter(Boolean);

      if (!origin || origins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Origin is not allowed"), false);
      }
    },
    credentials: true,
  },
})
export class LiveArenaGateway {
  @WebSocketServer()
  private server?: Server;

  emit(event: string, payload: Record<string, unknown>): void {
    this.server?.emit(event, payload);
  }
}
