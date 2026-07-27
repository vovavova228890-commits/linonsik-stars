import { Router } from "express";
import healthRouter from "./health";
import adminRouter from "./admin";

const router = Router();

router.use(healthRouter);
router.use("/admin", adminRouter);

export default router;
