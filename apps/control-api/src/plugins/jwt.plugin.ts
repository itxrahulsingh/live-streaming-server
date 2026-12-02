// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

import fp from "fastify-plugin";
import jwt from "@fastify/jwt";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { loadConfig } from "../config.js";

export type AdminJwtPayload = {
  sub: string;
  email: string;
  role: string;
};

declare module "fastify" {
  interface FastifyInstance {
    verifyAdmin(request: FastifyRequest): Promise<AdminJwtPayload>;
  }
  interface FastifyRequest {
    adminUser?: AdminJwtPayload;
  }
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: AdminJwtPayload;
    user: AdminJwtPayload;
  }
}

export default fp(async function jwtPlugin(app: FastifyInstance) {
  const config = loadConfig();

  await app.register(jwt, {
    secret: config.adminJwtSecret,
    sign: { expiresIn: "8h" },
  });

  app.decorate("verifyAdmin", async function (request: FastifyRequest): Promise<AdminJwtPayload> {
    await request.jwtVerify();
    return request.user as AdminJwtPayload;
  });
});
