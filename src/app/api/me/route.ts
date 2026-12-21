import { json, requireUser, route } from "@/lib/http";
import { publicUser } from "@/lib/user-view";

export const GET = route(async (request: Request) => json({ user: publicUser(await requireUser(request)) }));
