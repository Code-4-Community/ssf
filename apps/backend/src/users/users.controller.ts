import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Body,
  Patch,
  Req,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { User } from './users.entity';
import { userSchemaDto } from './dtos/userSchema.dto';
import { UpdateUserInfoDto } from './dtos/update-user-info.dto';
import { PendingApplication, Role } from './types';
import { AuthenticatedRequest } from '../auth/authenticated-request';
import { AdminStatsDto } from './dtos/admin-stats.dto';
import { PantryStatsDto } from '../pantries/dtos/pantry-stats.dto';
import { ManufacturerStatsDto } from '../foodManufacturers/dtos/manufacturer-stats.dto';
import { Roles } from '../auth/roles.decorator';
import { CheckOwnership, OwnerIdResolver } from '../auth/ownership.decorator';
import { VolunteerStatsDto } from '../volunteers/dtos/volunteer-stats.dto';

const resolveUserAuthorizedUserIds: OwnerIdResolver = async ({ entityId }) => [
  entityId,
];

@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  @Get('/me')
  getCurrentUser(@Req() req: AuthenticatedRequest): Promise<User> {
    return this.usersService.findOne(req.user.id);
  }

  @CheckOwnership({
    idParam: 'id',
    resolver: resolveUserAuthorizedUserIds,
  })
  @Get('/:id/stats')
  async getUserDashboardStats(
    @Param('id', ParseIntPipe) userId: number,
  ): Promise<
    AdminStatsDto | PantryStatsDto | ManufacturerStatsDto | VolunteerStatsDto
  > {
    return this.usersService.getUserDashboardStats(userId);
  }

  @Roles(Role.ADMIN)
  @Get('/admin/recent-pending-applications')
  async getRecentPendingApplications(): Promise<PendingApplication[]> {
    return this.usersService.getRecentPendingApplications();
  }

  @CheckOwnership({
    idParam: 'id',
    resolver: resolveUserAuthorizedUserIds,
  })
  @Patch('/:id')
  async updateInfo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserInfoDto,
  ): Promise<User> {
    return this.usersService.update(id, dto);
  }

  @Patch('/:id/promote-volunteer')
  @Roles(Role.ADMIN)
  async promoteToAdmin(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.usersService.promoteVolunteerToAdmin(id);
  }

  // Keeping these two as functionality seems useful
  @Roles(Role.ADMIN)
  @Patch('/:id/deactivate')
  async deactivateUser(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.usersService.deactivate(id);
  }

  @Roles(Role.ADMIN)
  @Patch('/:id/reactivate')
  async reactivateUser(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.usersService.reactivate(id);
  }

  // Creating users directly (any role, including admin) is admin-only.
  // Pantries and manufacturers are created through their application flows.
  @Roles(Role.ADMIN)
  @Post('/')
  async createUser(@Body() createUserDto: userSchemaDto): Promise<User> {
    return this.usersService.create(createUserDto);
  }
}
