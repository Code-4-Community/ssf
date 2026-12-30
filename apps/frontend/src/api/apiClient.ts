import { fetchAuthSession, signOut } from 'aws-amplify/auth';
import axios, {
  AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios';
import { NavigateFunction } from 'react-router-dom';
import { ROUTES } from '../routes';
import {
  User,
  FoodRequest,
  FoodManufacturer,
  DonationItem,
  Donation,
  CreateFoodRequestBody,
  Pantry,
  PantryApplicationDto,
  ManufacturerApplicationDto,
  OrderSummary,
  UserDto,
  OrderDetails,
  ConfirmDeliveryDto,
  OrderWithoutRelations,
  FoodRequestSummaryDto,
  PantryWithUser,
  Assignments,
  PantryStats,
  TotalStats,
  CreateDonationDto,
  UpdateProfileFields,
  UpdatePantryApplicationDto,
  UpdateFoodManufacturerApplicationDto,
  MatchingManufacturersDto,
  MatchingItemsDto,
  CreateOrderDto,
  DonationDetails,
  VolunteerOrder,
  VolunteerAction,
  ApprovedPantryResponse,
  UpdatePantryVolunteersDto,
  BulkUpdateTrackingCostDto,
  UpdateDonationItemDetailsDto,
  PendingApplication,
  UpdateFoodRequestBody,
  DonationReminderDto,
  ReplaceDonationItemDto,
  OrderDonationItemDto,
  UpdateAllocationsDto,
  ManufacturerSummary,
} from 'types/types';

const defaultBaseUrl =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000';

export class ApiClient {
  private axiosInstance: AxiosInstance;
  private navigate: NavigateFunction | null = null;
  private isHandlingUnauthorized = false;

  public setNavigate(navigate: NavigateFunction): void {
    this.navigate = navigate;
  }

  constructor() {
    this.axiosInstance = axios.create({ baseURL: defaultBaseUrl });

    // Attach the access token to each request if available
    // All API requests will go through this interceptor, making the user required to login
    this.axiosInstance.interceptors.request.use(
      async (config: InternalAxiosRequestConfig) => {
        const session = await fetchAuthSession();
        const token = session.tokens?.accessToken?.toString();

        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
      },
      (error) => Promise.reject(error),
    );

    this.axiosInstance.interceptors.response.use(
      (response) => response,
      async (error: AxiosError) => {
        // 401 = signed in to Cognito, but the backend rejected the session
        // (e.g. no active SSF user is linked to this login). Sign out so the
        // user isn't stuck in a logged-in state with no profile.
        if (error.response?.status === 401) {
          await this.handleUnauthorized();
        } else if (error.response?.status === 403) {
          if (this.navigate) {
            this.navigate(ROUTES.UNAUTHORIZED);
          } else {
            window.location.replace(ROUTES.UNAUTHORIZED);
          }
        }
        return Promise.reject(error);
      },
    );
  }

  private async handleUnauthorized(): Promise<void> {
    if (this.isHandlingUnauthorized) return;
    // Only act when a Cognito session exists; a 401 on a public page
    // (not signed in) shouldn't redirect anyone.
    const session = await fetchAuthSession();
    if (!session.tokens) return;
    this.isHandlingUnauthorized = true;
    try {
      await signOut();
    } finally {
      const state = {
        authError:
          "We couldn't find an active SSF account for this login. Please contact an administrator.",
      };
      if (this.navigate) {
        this.navigate(ROUTES.LOGIN, { replace: true, state });
      } else {
        window.location.replace(ROUTES.LOGIN);
      }
      this.isHandlingUnauthorized = false;
    }
  }

  public async getUserStats(userId: number) {
    return this.axiosInstance
      .get(`/api/users/${userId}/stats`)
      .then((response) => response.data);
  }

  public async postDonation(body: CreateDonationDto): Promise<Donation> {
    return this.axiosInstance
      .post('/api/donations/', body)
      .then((response) => response.data);
  }

  public async createFoodRequest(
    body: CreateFoodRequestBody,
  ): Promise<FoodRequest> {
    return this.axiosInstance
      .post('/api/requests/', body)
      .then((response) => response.data);
  }

  public async updateFoodRequest(
    requestId: number,
    body: UpdateFoodRequestBody,
  ): Promise<void> {
    await this.axiosInstance.patch(`/api/requests/${requestId}`, body);
  }

  public async deleteFoodRequest(requestId: number): Promise<void> {
    await this.axiosInstance.delete(`/api/requests/${requestId}`);
  }

  public async closeFoodRequest(requestId: number): Promise<void> {
    await this.axiosInstance.patch(`/api/requests/${requestId}/close`, {});
  }

  public async getAllDonations(): Promise<Donation[]> {
    return this.axiosInstance
      .get('/api/donations')
      .then((response) => response.data);
  }

  public async getAllDonationsByFoodManufacturer(): Promise<DonationDetails[]> {
    return this.axiosInstance
      .get('/api/manufacturers/me/donations')
      .then((response) => response.data);
  }

  public async postUser(data: UserDto): Promise<User> {
    return this.axiosInstance
      .post(`/api/users`, data)
      .then((response) => response.data);
  }

  public async getAllPendingPantries(): Promise<PantryWithUser[]> {
    return this.axiosInstance
      .get('/api/pantries/pending')
      .then((response) => response.data);
  }

  public async getAllPendingFoodManufacturers(): Promise<FoodManufacturer[]> {
    return this.axiosInstance
      .get('/api/manufacturers/pending')
      .then((response) => response.data);
  }

  public async getApprovedFoodManufacturers(): Promise<FoodManufacturer[]> {
    return this.axiosInstance
      .get('/api/manufacturers/approved')
      .then((response) => response.data);
  }

  public async getFoodManufacturer(
    manufacturerId: number,
  ): Promise<FoodManufacturer> {
    return this.axiosInstance
      .get(`/api/manufacturers/${manufacturerId}`)
      .then((response) => response.data);
  }

  public async getApprovedPantries(): Promise<ApprovedPantryResponse[]> {
    return this.axiosInstance
      .get(`/api/pantries/approved`)
      .then((response) => response.data);
  }

  public async getPantryOrders(): Promise<OrderSummary[]> {
    return this.axiosInstance
      .get('/api/pantries/me/orders')
      .then((response) => response.data);
  }

  public async getPantry(pantryId: number): Promise<PantryWithUser> {
    return this.axiosInstance
      .get(`/api/pantries/${pantryId}`)
      .then((response) => response.data);
  }

  public async postPantry(data: PantryApplicationDto): Promise<void> {
    await this.axiosInstance.post(`/api/pantries`, data);
  }

  public async getPantryStats(params?: {
    pantryNames?: string[];
    years?: number[];
    page?: number;
  }): Promise<PantryStats[]> {
    return this.axiosInstance
      .get('/api/pantries/stats-by-pantry', {
        params: {
          ...(params?.pantryNames?.length && {
            pantryNames: params.pantryNames,
          }),
          ...(params?.years?.length && { years: params.years }),
          ...(params?.page && { page: params.page }),
        },
      })
      .then((response) => response.data);
  }

  public async getTotalStats(years?: number[]): Promise<TotalStats> {
    return this.axiosInstance
      .get('/api/pantries/total-stats', {
        params: {
          ...(years?.length && { years }),
        },
      })
      .then((response) => response.data);
  }

  public async getApprovedPantryNames(): Promise<string[]> {
    return this.axiosInstance
      .get('/api/pantries/approved-names')
      .then((response) => response.data);
  }

  public async getPantryOrderYears(): Promise<number[]> {
    return this.axiosInstance
      .get('/api/pantries/available-years-stats')
      .then((response) => response.data);
  }

  public async getFoodRequestFromOrder(
    orderId: number,
  ): Promise<FoodRequestSummaryDto | null> {
    return this.axiosInstance
      .get(`/api/orders/${orderId}/request`)
      .then((response) => response.data);
  }

  public async getVolunteers(): Promise<Assignments[]> {
    return this.axiosInstance
      .get('/api/volunteers')
      .then((response) => response.data);
  }

  public async getVolunteerPantries(userId: number): Promise<Pantry[]> {
    return this.axiosInstance
      .get(`/api/volunteers/${userId}/pantries`)
      .then((response) => response.data);
  }

  public async getVolunteerOrders(userId: number): Promise<VolunteerOrder[]> {
    return this.axiosInstance
      .get(`/api/volunteers/${userId}/orders`)
      .then((response) => response.data);
  }

  public async getVolunteerRecentOrders(): Promise<VolunteerOrder[]> {
    return this.axiosInstance
      .get(`/api/volunteers/me/recent-orders`)
      .then((response) => response.data);
  }

  public async getRecentPendingApplications(): Promise<PendingApplication[]> {
    return this.axiosInstance
      .get(`/api/users/admin/recent-pending-applications`)
      .then((response) => response.data);
  }

  public async completeOrderAction(
    orderId: number,
    action: VolunteerAction,
  ): Promise<void> {
    await this.axiosInstance.patch(`/api/orders/${orderId}/complete-action`, {
      action,
    });
  }

  public async updateUser(
    userId: number,
    fields: UpdateProfileFields,
  ): Promise<User> {
    return this.axiosInstance
      .patch(`/api/users/${userId}`, fields)
      .then((response) => response.data);
  }

  public async promoteVolunteerToAdmin(userId: number): Promise<void> {
    await this.axiosInstance.patch(`/api/users/${userId}/promote-volunteer`);
  }

  public async deactivateUser(userId: number): Promise<void> {
    await this.axiosInstance.patch(`/api/users/${userId}/deactivate`);
  }

  public async reactivateUser(userId: number): Promise<void> {
    await this.axiosInstance.patch(`/api/users/${userId}/reactivate`);
  }

  public async getFoodRequest(requestId: number): Promise<FoodRequest> {
    return this.axiosInstance
      .get(`/api/requests/${requestId}`)
      .then((response) => response.data);
  }

  public async getDonationItemsByDonationId(
    donationId: number,
  ): Promise<DonationItem[]> {
    return this.axiosInstance
      .get(`/api/donation-items/${donationId}/all`)
      .then((response) => response.data);
  }

  public async confirmOrderDelivery(
    orderId: number,
    dto: ConfirmDeliveryDto,
    photos: File[],
  ): Promise<void> {
    const formData = new FormData();

    formData.append('dateReceived', dto.dateReceived);
    if (dto.feedback) {
      formData.append('feedback', dto.feedback);
    }

    for (const file of photos) {
      formData.append('photos', file);
    }

    await this.axiosInstance.patch(
      `/api/orders/${orderId}/confirm-delivery`,
      formData,
    );
  }

  public async postManufacturer(
    data: ManufacturerApplicationDto,
  ): Promise<void> {
    await this.axiosInstance.post(`/api/manufacturers/application`, data);
  }

  public async getAllOrders(): Promise<OrderSummary[]> {
    return this.axiosInstance
      .get('/api/orders/')
      .then((response) => response.data);
  }

  public async getOrderDetailsListFromRequest(
    requestId: number,
  ): Promise<OrderDetails[]> {
    return this.axiosInstance
      .get(`/api/requests/${requestId}/order-details`)
      .then((response) => response.data);
  }

  public async getOrder(orderId: number): Promise<OrderDetails> {
    return this.axiosInstance
      .get(`/api/orders/${orderId}`)
      .then((response) => response.data);
  }

  public async getOrderDonationItems(
    orderId: number,
  ): Promise<OrderDonationItemDto[]> {
    return this.axiosInstance
      .get(`/api/orders/${orderId}/donation-items`)
      .then((response) => response.data);
  }

  public async editAllocations(
    orderId: number,
    dto: UpdateAllocationsDto,
  ): Promise<void> {
    await this.axiosInstance.patch(`/api/orders/${orderId}/allocations`, dto);
  }

  public async closeOrder(orderId: number): Promise<void> {
    await this.axiosInstance.patch(`/api/orders/${orderId}/close`, {});
  }

  public async updatePantryApplicationData(
    pantryId: number,
    data: UpdatePantryApplicationDto,
  ): Promise<Pantry> {
    return this.axiosInstance
      .patch(`/api/pantries/${pantryId}/application`, data)
      .then((response) => response.data);
  }

  public async createOrder(
    dto: CreateOrderDto,
  ): Promise<OrderWithoutRelations> {
    return this.axiosInstance
      .post(`/api/orders`, dto)
      .then((response) => response.data);
  }

  public async updatePantry(
    pantryId: number,
    decision: 'approve' | 'deny',
  ): Promise<void> {
    await this.axiosInstance.patch(`/api/pantries/${pantryId}/${decision}`, {
      pantryId,
    });
  }

  public async updatePantryVolunteers(
    pantryId: number,
    body: UpdatePantryVolunteersDto,
  ): Promise<void> {
    await this.axiosInstance.patch(
      `/api/pantries/${pantryId}/volunteers`,
      body,
    );
  }

  public async updateFoodManufacturer(
    manufacturerId: number,
    decision: 'approve' | 'deny',
  ): Promise<void> {
    await this.axiosInstance.patch(
      `/api/manufacturers/${manufacturerId}/${decision}`,
      {
        manufacturerId,
      },
    );
  }

  public async getPantryRequests(): Promise<FoodRequestSummaryDto[]> {
    return this.axiosInstance
      .get('/api/pantries/me/requests')
      .then((response) => response.data);
  }

  public async getVolunteerAssignedRequests(): Promise<
    FoodRequestSummaryDto[]
  > {
    return this.axiosInstance
      .get(`/api/volunteers/me/assigned-requests`)
      .then((response) => response.data);
  }

  public async getAllFoodRequests(): Promise<FoodRequestSummaryDto[]> {
    return this.axiosInstance
      .get(`/api/requests/`)
      .then((response) => response.data);
  }

  public async getCurrentUserPantryId(): Promise<number> {
    return this.axiosInstance
      .get('/api/pantries/my-id')
      .then((response) => response.data);
  }

  public async getCurrentUserFoodManufacturerId(): Promise<number> {
    return this.axiosInstance
      .get('/api/manufacturers/my-id')
      .then((response) => response.data);
  }

  public async getMyFoodManufacturers(): Promise<ManufacturerSummary[]> {
    return this.axiosInstance
      .get('/api/manufacturers/me')
      .then((response) => response.data);
  }

  public async getNextTwoDonationReminders(): Promise<DonationReminderDto[]> {
    return this.axiosInstance
      .get(`/api/manufacturers/me/next-two-reminders`)
      .then((response) => response.data);
  }

  public async bulkUpdateTrackingCostInfo(
    data: BulkUpdateTrackingCostDto,
  ): Promise<void> {
    await this.axiosInstance.patch(
      '/api/orders/bulk-update-tracking-cost-info',
      data,
    );
  }

  public async updateDonationItemDetails(
    donationId: number,
    items: UpdateDonationItemDetailsDto[],
  ): Promise<void> {
    await this.axiosInstance.patch(
      `/api/donations/${donationId}/item-details`,
      items,
    );
  }

  public async editDonationItems(
    donationId: number,
    items: ReplaceDonationItemDto[],
  ): Promise<void> {
    await this.axiosInstance.patch(`/api/donations/${donationId}/item`, items);
  }

  public async deleteDonation(donationId: number): Promise<void> {
    await this.axiosInstance.delete(`/api/donations/${donationId}`);
  }

  public async updateFoodManufacturerApplicationData(
    manufacturerId: number,
    data: UpdateFoodManufacturerApplicationDto,
  ): Promise<FoodManufacturer> {
    return this.axiosInstance
      .patch(`/api/manufacturers/${manufacturerId}/application`, data)
      .then((response) => response.data);
  }

  public async getMe(): Promise<User> {
    return this.axiosInstance
      .get('/api/users/me')
      .then((response) => response.data);
  }

  public async getMatchingManufacturers(
    requestId: number,
  ): Promise<MatchingManufacturersDto> {
    return this.axiosInstance
      .get(`/api/requests/${requestId}/matching-manufacturers`)
      .then((response) => response.data);
  }

  public async getAvailableItemsForManufacturer(
    requestId: number,
    manufacturerId: number,
  ): Promise<MatchingItemsDto> {
    return this.axiosInstance
      .get(
        `/api/requests/${requestId}/matching-manufacturers/${manufacturerId}/available-items`,
      )
      .then((response) => response.data);
  }
}

export default new ApiClient();
