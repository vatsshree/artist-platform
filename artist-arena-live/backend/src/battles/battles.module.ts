import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuthModule } from "../auth/auth.module";
import { BattleParticipantEntity } from "./entities/battle-participant.entity";
import { BattleEntity } from "./entities/battle.entity";
import { BattlesController } from "./battle.controller";
import { BattlesService } from "./battle.service";

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([BattleEntity, BattleParticipantEntity]),
  ],
  controllers: [BattlesController],
  providers: [BattlesService],
  exports: [BattlesService],
})
export class BattlesModule {}
