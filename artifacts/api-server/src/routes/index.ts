import { Router } from "express";
import healthRouter from "./health";
import adminRouter from "./admin";
import publicRouter from "./public";

const router = Router();

router.use(healthRouter);
router.use("/public", publicRouter);
router.use("/admin", adminRouter);

export default router;
