import { filterReqHeaders } from "@/lib/filterReqHeaders";
import { redactedJson } from "@/lib/redact";
import { Injectable, NestMiddleware, Logger } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";
import { randomUUID as uuid } from "node:crypto";

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  private readonly logger = new Logger("RequestIdMiddleware - NestMiddleware");

  use(req: Request, res: Response, next: NextFunction) {
    const requestId = uuid();
    req.headers["X-Request-Id"] = requestId;
    const { method, headers, body: requestBody, baseUrl } = req;
    // Bodies carry passwords, client secrets, refresh tokens and authorization codes.
    const jsonBodyString = requestBody && typeof requestBody === "object" ? redactedJson(requestBody) : "{}";

    this.logger.log("Incoming Request", {
      requestId,
      method,
      url: baseUrl,
      headers: filterReqHeaders(headers),
      requestBody: jsonBodyString,
      timestamp: new Date().toISOString(),
    });

    next();
  }
}
