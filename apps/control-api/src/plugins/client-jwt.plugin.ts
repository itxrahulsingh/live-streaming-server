// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
// Client portal auth helpers — reuses the same JWT secret as admin, distinguished by `type` claim.

import fp from "fastify-plugin";
import type { FastifyInstance, FastifyRequest } from "fastify";

export type ClientJwtPayload = {
  sub: string;    // client id
  email: string;
  name: string;
  type: "client";
};

const COOKIE = "kliff_client_token";

declare module "fastify" {
  interface FastifyInstance {
    signClientToken(payload: Omit<ClientJwtPayload, "type">): string;
    verifyClient(request: FastifyRequest): Promise<ClientJwtPayload>;
  }
  interface FastifyRequest {
    clientUser?: ClientJwtPayload;
  }
}

export default fp(async function clientJwtPlugin(app: FastifyInstance) {
  app.decorate("signClientToken", function (payload: Omit<ClientJwtPayload, "type">): string {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return app.jwt.sign({ ...payload, type: "client" } as any, { expiresIn: "24h" });
  });

  app.decorate("verifyClient", async function (request: FastifyRequest): Promise<ClientJwtPayload> {
    const token = request.cookies?.[COOKIE] ?? extractBearer(request);
    if (!token) throw Object.assign(new Error("Not authenticated"), { statusCode: 401 });
    try {
      const payload = app.jwt.verify<ClientJwtPayload>(token);
      if (payload.type !== "client") throw new Error("wrong token type");
      request.clientUser = payload;
      return payload;
    } catch {
      throw Object.assign(new Error("Not authenticated"), { statusCode: 401 });
    }
  });
});

function extractBearer(req: FastifyRequest): string | null {
  const auth = (req.headers as Record<string, string>)["authorization"] ?? "";
  return auth.startsWith("Bearer ") ? auth.slice(7) : null;
}
