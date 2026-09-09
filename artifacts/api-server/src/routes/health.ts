import { Router, type IRouter, type Request, type Response } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";

const router: IRouter = Router();

const sendHealth = (_req: Request, res: Response) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
};

// The artifact runtime probes the service root after stripping its public
// prefix (/api or /api-second). Keep both paths healthy.
router.get("/", sendHealth);
router.get("/healthz", sendHealth);

export default router;
