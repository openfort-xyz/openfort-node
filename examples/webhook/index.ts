import express, { type Request, type Response } from "express";
import "dotenv/config";
import Openfort from "@openfort/openfort-node";

interface WebhookEvent {
	type: string;
	data: {
		id: string;
		[key: string]: unknown;
	};
}

const app = express();
const port = process.env.APP_PORT || "3001";

app.post(
	"/webhook/openfort",
	express.raw({ type: "application/json" }),
	async (req: Request, res: Response) => {
		const openfort = new Openfort(process.env.OPENFORT_SECRET_KEY!, {
			basePath: process.env.OPENFORT_BASE_URL,
			// The whsec_... value from the dashboard's webhook settings.
			webhookSecret: process.env.OPENFORT_WEBHOOK_SECRET,
		});
		try {
			const signature = req.headers["openfort-signature"];
			if (typeof signature !== "string") {
				throw new Error("Missing or invalid openfort-signature header");
			}
			const event = await openfort.constructWebhookEvent<WebhookEvent>(
				req.body.toString(),
				signature,
			);
			const eventType = String(event.type).replace(/[\r\n]/g, "");
			const eventId = String(event.data.id).replace(/[\r\n]/g, "");
			console.info("Received webhook event:", eventType, eventId);
			res.status(200).send("OK");
		} catch (e) {
			console.error((e as Error).message);
			res.status(400).send("Invalid webhook");
		}
	},
);

app.listen(port, () => {
	console.info(`Server is running on http://localhost:${port}`);
});
