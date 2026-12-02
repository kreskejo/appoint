import { Injectable, NestMiddleware } from "@nestjs/common";
import { json } from "body-parser";
import type { Request, Response } from "express";

@Injectable()
export class JsonBodyMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: (error?: unknown) => void): void {
    json()(req, res, (error?: unknown) => {
      // Express 5 leaves the body undefined when a request has none; Express 4 gave handlers an empty
      // object. Controllers and their validation are written for the object.
      if (!error && req.body === undefined) {
        req.body = {};
      }
      next(error);
    });
  }
}
