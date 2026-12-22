import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import { AuthenticatedArtist } from "../types/authenticated-artist";

export const CurrentArtist = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedArtist | undefined =>
    context.switchToHttp().getRequest<{ user?: AuthenticatedArtist }>().user,
);
