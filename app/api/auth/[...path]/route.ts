import { auth } from "@/lib/auth/server";

type AuthRouteContext = {
  params: Promise<{ path: string[] }>;
};

export function GET(
  request: Request,
  context: AuthRouteContext,
): Promise<Response> {
  return auth.handler().GET(request, context);
}

export function POST(
  request: Request,
  context: AuthRouteContext,
): Promise<Response> {
  return auth.handler().POST(request, context);
}

export function PUT(
  request: Request,
  context: AuthRouteContext,
): Promise<Response> {
  return auth.handler().PUT(request, context);
}

export function PATCH(
  request: Request,
  context: AuthRouteContext,
): Promise<Response> {
  return auth.handler().PATCH(request, context);
}

export function DELETE(
  request: Request,
  context: AuthRouteContext,
): Promise<Response> {
  return auth.handler().DELETE(request, context);
}
