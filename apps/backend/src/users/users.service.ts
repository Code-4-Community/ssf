import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { User } from './users.entity';
import { PendingApplication, Role } from './types';
import { validateId } from '../utils/validation.utils';
import { UpdateUserInfoDto } from './dtos/update-user-info.dto';
import { AuthService } from '../auth/auth.service';
import { userSchemaDto } from './dtos/userSchema.dto';
import { SignUpDto } from '../auth/dtos/sign-up.dto';
import { emailTemplates } from '../emails/emailTemplates';
import { EmailsService } from '../emails/email.service';
import { FoodRequest } from '../foodRequests/request.entity';
import { Order } from '../orders/order.entity';
import { Donation } from '../donations/donations.entity';
import { PantryStatsDto } from '../pantries/dtos/pantry-stats.dto';
import { ManufacturerStatsDto } from '../foodManufacturers/dtos/manufacturer-stats.dto';
import { PantriesService } from '../pantries/pantries.service';
import { FoodManufacturersService } from '../foodManufacturers/manufacturers.service';
import { AdminStatsDto } from './dtos/admin-stats.dto';
import { Pantry } from '../pantries/pantries.entity';
import { FoodManufacturer } from '../foodManufacturers/manufacturers.entity';
import { ApplicationStatus } from '../shared/types';
import { VolunteerStatsDto } from '../volunteers/dtos/volunteer-stats.dto';
import { VolunteersService } from '../volunteers/volunteers.service';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private repo: Repository<User>,
    @InjectRepository(FoodRequest)
    private foodRequestRepo: Repository<FoodRequest>,
    @InjectRepository(Order)
    private orderRepo: Repository<Order>,
    @InjectRepository(Donation)
    private donationRepo: Repository<Donation>,
    @InjectRepository(Pantry)
    private pantryRepo: Repository<Pantry>,
    @InjectRepository(FoodManufacturer)
    private fmRepo: Repository<FoodManufacturer>,
    @InjectDataSource()
    private dataSource: DataSource,
    private authService: AuthService,
    private emailsService: EmailsService,
    @Inject(forwardRef(() => PantriesService))
    private pantriesService: PantriesService,
    @Inject(forwardRef(() => FoodManufacturersService))
    private foodManufacturersService: FoodManufacturersService,
    private moduleRef: ModuleRef,
  ) {}

  async create(createUserDto: userSchemaDto): Promise<User> {
    const { email, firstName, lastName, phone, role } = createUserDto;
    const emailsEnabled = process.env.SEND_AUTOMATED_EMAILS === 'true';

    // Just save to DB if emails are disabled (no Cognito creation)
    if (!emailsEnabled) {
      const user = this.repo.create({
        role,
        firstName,
        lastName,
        email,
        phone,
      });
      return this.repo.save(user);
    }

    // Pantry and food manufacturer users must already exist in the DB
    // (created during application) before a Cognito account is made
    if (role === Role.PANTRY || role === Role.FOODMANUFACTURER) {
      const usersWithEmail = await this.repo.findBy({ email });
      if (usersWithEmail.length === 0) {
        throw new NotFoundException(`User with email ${email} not found`);
      }

      // If this person already has a provisioned account (e.g. they represent
      // another manufacturer), reuse it instead of creating a second Cognito
      // user, so one login can represent multiple manufacturers.
      const provisionedUser = usersWithEmail.find((u) => u.userCognitoSub);
      if (provisionedUser) {
        return provisionedUser;
      }

      const applicationUser = usersWithEmail[0];
      const signUpDto: SignUpDto = { firstName, lastName, email, role };
      applicationUser.userCognitoSub = await this.authService.adminCreateUser(
        signUpDto,
      );
      return this.repo.save(applicationUser);
    }

    // Create Cognito user and save to DB
    const signUpDto: SignUpDto = { firstName, lastName, email, role };
    const userCognitoSub = await this.authService.adminCreateUser(signUpDto);
    const user = this.repo.create({
      role,
      firstName,
      lastName,
      email,
      phone,
      userCognitoSub,
    });

    await this.repo.save(user);

    // Send welcome email to new volunteers (only after successful creation)
    if (role === Role.VOLUNTEER) {
      try {
        const message = emailTemplates.volunteerAccountCreated();
        await this.emailsService.sendEmails({
          toEmail: email,
          subject: message.subject,
          bodyHtml: message.bodyHTML,
        });
      } catch {
        throw new InternalServerErrorException(
          'Failed to send account created notification email to volunteer',
        );
      }
    }

    return user;
  }

  async findOne(id: number): Promise<User> {
    validateId(id, 'User');

    const user = await this.repo.findOneBy({ id });

    if (!user) {
      throw new NotFoundException(`User ${id} not found`);
    }
    return user;
  }

  // given userIds should not have duplicates
  async findByIds(userIds: number[]): Promise<User[]> {
    userIds.forEach((id) => validateId(id, 'User'));

    const users = await this.repo.findBy({ id: In(userIds) });

    if (users.length !== userIds.length) {
      const foundIds = new Set(users.map((u) => u.id));
      const missingIds = userIds.filter((id) => !foundIds.has(id));
      throw new NotFoundException(`Users not found: ${missingIds.join(', ')}`);
    }

    return users;
  }

  async getRecentPendingApplications(): Promise<PendingApplication[]> {
    const [pendingPantries, pendingFMs] = await Promise.all([
      this.pantryRepo.find({
        where: { status: ApplicationStatus.PENDING },
        select: ['pantryId', 'pantryName', 'dateApplied'],
        order: { dateApplied: 'DESC' },
        take: 4,
      }),
      this.fmRepo.find({
        where: { status: ApplicationStatus.PENDING },
        select: ['foodManufacturerId', 'foodManufacturerName', 'dateApplied'],
        order: { dateApplied: 'DESC' },
        take: 4,
      }),
    ]);

    const combined: PendingApplication[] = [
      ...pendingPantries.map((p) => ({
        id: p.pantryId,
        name: p.pantryName,
        type: 'pantry' as const,
        dateApplied: p.dateApplied,
      })),
      ...pendingFMs.map((fm) => ({
        id: fm.foodManufacturerId,
        name: fm.foodManufacturerName,
        type: 'food_manufacturer' as const,
        dateApplied: fm.dateApplied,
      })),
    ];

    return combined
      .sort((a, b) => b.dateApplied.getTime() - a.dateApplied.getTime())
      .slice(0, 4);
  }

  async update(id: number, dto: UpdateUserInfoDto): Promise<User> {
    validateId(id, 'User');

    if (
      dto.firstName === undefined &&
      dto.lastName === undefined &&
      dto.phone === undefined
    ) {
      throw new BadRequestException(
        'At least one field must be provided to update',
      );
    }

    const user = await this.findOne(id);

    if (!user) {
      throw new NotFoundException(`User ${id} not found`);
    }

    Object.assign(user, dto);

    return this.repo.save(user);
  }

  async deactivate(id: number): Promise<void> {
    const user = await this.findOne(id);

    if (!user.active) {
      throw new BadRequestException(`User ${id} is already inactive`);
    }

    // Disable the Cognito account first so a failure leaves active field unchanged.
    // Users without a Cognito account (empty sub) have nothing to disable.
    // The only users without a Cognito account are unapproved FMs and pantries
    if (user.userCognitoSub) {
      try {
        await this.authService.adminDisableUser(user.email);
      } catch (error) {
        // The Cognito account was already deleted (e.g. by hand in the AWS
        // console), so there is nothing left to disable. Still deactivate the
        // row; otherwise the user could never be deactivated.
        if (!(error instanceof NotFoundException)) throw error;
      }
    }

    user.active = false;
    await this.repo.save(user);
  }

  async reactivate(id: number): Promise<void> {
    const user = await this.findOne(id);

    if (user.active) {
      throw new BadRequestException(`User ${id} is already active`);
    }

    // Re-enable the Cognito account first so a failure leaves active field unchanged.
    // Users without a Cognito account (empty sub) have nothing to enable.
    if (user.userCognitoSub) {
      try {
        await this.authService.adminEnableUser(user.email);
      } catch (error) {
        // Reactivating without a login would leave an active user who can't
        // sign in, so refuse with a clear message instead.
        if (error instanceof NotFoundException) {
          throw new BadRequestException(
            `User ${id}'s account no longer exists, so they can't be reactivated. Add them again instead.`,
          );
        }
        throw error;
      }
    }

    user.active = true;
    await this.repo.save(user);
  }

  async findUsersByRoles(roles: Role[]): Promise<User[]> {
    return this.repo.find({
      where: { role: In(roles) },
      relations: ['pantries'],
    });
  }

  async findUserByCognitoId(cognitoId: string): Promise<User> {
    const user = await this.repo.findOneBy({ userCognitoSub: cognitoId });
    if (!user) {
      throw new NotFoundException(`User with cognitoId ${cognitoId} not found`);
    }
    return user;
  }

  async getAdminAggregatedStats(): Promise<AdminStatsDto> {
    const [foodRequestsCount, ordersCount, donationsCount, volunteersCount] =
      await Promise.all([
        this.foodRequestRepo.count(),
        this.orderRepo.count(),
        this.donationRepo.count(),
        this.repo.count({ where: { role: Role.VOLUNTEER } }),
      ]);

    return {
      'Food Requests': foodRequestsCount.toString(),
      Orders: ordersCount.toString(),
      Donations: donationsCount.toString(),
      Volunteers: volunteersCount.toString(),
    };
  }

  async getUserDashboardStats(
    userId: number,
  ): Promise<
    AdminStatsDto | PantryStatsDto | ManufacturerStatsDto | VolunteerStatsDto
  > {
    const user = await this.findOne(userId);

    if (user.role === Role.ADMIN) {
      return this.getAdminAggregatedStats();
    } else if (user.role === Role.VOLUNTEER) {
      // Resolved lazily via ModuleRef to avoid a UsersModule <-> VolunteersModule
      // circular module dependency.
      return this.moduleRef
        .get(VolunteersService, { strict: false })
        .getVolunteerDashboardStats(userId);
    } else if (user.role === Role.PANTRY) {
      return this.pantriesService.getDashboardStatsForUser(userId);
    } else if (user.role === Role.FOODMANUFACTURER) {
      return this.foodManufacturersService.getDashboardStatsForRepresentative(
        userId,
      );
    } else {
      throw new BadRequestException(`Unsupported role: ${user.role}`);
    }
  }

  async promoteVolunteerToAdmin(userId: number): Promise<void> {
    validateId(userId, 'User');

    const user = await this.repo.findOne({
      where: { id: userId },
      relations: ['pantries'],
    });

    if (!user) {
      throw new NotFoundException(`User ${userId} not found`);
    }

    if (user.role !== Role.VOLUNTEER) {
      throw new BadRequestException(
        `User ${userId} is not a volunteer. Current role: ${user.role}`,
      );
    }

    await this.dataSource.transaction(async (transactionManager) => {
      const userRepo = transactionManager.getRepository(User);

      user.role = Role.ADMIN;
      user.pantries = [];
      await userRepo.save(user);

      await this.authService.addUserToGroup(user.email, Role.ADMIN);
      await this.authService.removeUserFromGroup(user.email, Role.VOLUNTEER);
    });
  }
}
