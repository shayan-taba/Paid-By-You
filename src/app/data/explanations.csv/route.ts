import { serveDownload } from "@/lib/data/downloads";

export function GET(request: Request) {
  return serveDownload(request, "explanations");
}
