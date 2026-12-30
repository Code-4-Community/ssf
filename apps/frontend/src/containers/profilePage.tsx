import React, { useEffect, useState } from 'react';
import { Box, Center, Heading, Spinner, Text } from '@chakra-ui/react';
import ApiClient from '../api/apiClient';
import { AlertStatus, Role, UpdateProfileFields, User } from '../types/types';
import ProfileLeftPanel from '@components/forms/profileLeftPanel';
import ProfileAccountInfo from '@components/forms/profileAccountInfo';
import { getInitials } from '@utils/utils';
import { useAlert } from '../hooks/alert';
import { FloatingAlert } from '@components/floatingAlert';
import SignOutButton from '@components/signOutButton';
import axios from 'axios';

const ROLE_CONFIG: Record<Role, { label: string; avatarBg: string }> = {
  [Role.ADMIN]: { label: 'Admin', avatarBg: 'yellow.core' },
  [Role.VOLUNTEER]: { label: 'Volunteer', avatarBg: 'red' },
  [Role.PANTRY]: { label: 'Pantry', avatarBg: 'blue.400' },
  [Role.FOODMANUFACTURER]: { label: 'Food Manufacturer', avatarBg: 'teal.ssf' },
};

const ProfilePage: React.FC = () => {
  const [profile, setProfile] = useState<User | null>(null);
  const [orgName, setOrgName] = useState<string | null>(null);
  const [foodManufacturerId, setFoodManufacturerId] = useState<number | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [alertState, setAlertMessage] = useAlert();

  useEffect(() => {
    let cancelled = false;
    let retryTimeout: ReturnType<typeof setTimeout> | undefined;

    const fetchProfile = async () => {
      try {
        const user: User = await ApiClient.getMe();
        if (cancelled) return;
        setProfile(user);
        if (user.role === Role.PANTRY) {
          try {
            const pantryId = await ApiClient.getCurrentUserPantryId();
            const pantry = await ApiClient.getPantry(pantryId);
            if (!cancelled) setOrgName(pantry.pantryName);
          } catch {
            if (!cancelled) {
              setAlertMessage(
                'Failed to fetch pantry data.',
                AlertStatus.ERROR,
              );
            }
          }
        } else if (user.role === Role.FOODMANUFACTURER) {
          try {
            const fmId = await ApiClient.getCurrentUserFoodManufacturerId();
            if (!cancelled) setFoodManufacturerId(fmId);
            const fm = await ApiClient.getFoodManufacturer(fmId);
            if (!cancelled) setOrgName(fm.foodManufacturerName);
          } catch {
            if (!cancelled) {
              setAlertMessage(
                'Failed to fetch food manufacturer data.',
                AlertStatus.ERROR,
              );
            }
          }
        }
        if (!cancelled) setIsLoading(false);
      } catch (error) {
        if (cancelled) return;
        // Backend unreachable (e.g. still cold-starting) - keep the spinner
        // up and retry, rather than showing a permanent "not found" error.
        if (axios.isAxiosError(error) && !error.response) {
          retryTimeout = setTimeout(fetchProfile, 3000);
          return;
        }
        setAlertMessage(
          'Authentication error. Please log in and try again.',
          AlertStatus.ERROR,
        );
        setIsLoading(false);
      }
    };
    fetchProfile();

    return () => {
      cancelled = true;
      clearTimeout(retryTimeout);
    };
  }, [setAlertMessage]);

  const handleSave = async (fields: UpdateProfileFields): Promise<boolean> => {
    if (!profile) {
      setAlertMessage('Profile not found.', AlertStatus.ERROR);
      return false;
    }

    try {
      const updated: User = await ApiClient.updateUser(profile.id, fields);
      setProfile(updated);
      return true;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        if (status === 400 || status === 404) {
          setAlertMessage(error.response?.data?.message, AlertStatus.ERROR);
        } else {
          setAlertMessage(
            'Profile unable to be edited. Please try again later.',
            AlertStatus.ERROR,
          );
        }
      } else {
        setAlertMessage(
          'An unexpected error occurred. Please try again.',
          AlertStatus.ERROR,
        );
      }
      return false;
    }
  };

  if (isLoading) {
    return (
      <Center minH="100vh">
        <Spinner />
      </Center>
    );
  }

  if (!profile) {
    return (
      <Center minH="100vh" flexDirection="column" gap={4}>
        <Text color="red.500">We couldn't load your profile.</Text>
        <SignOutButton />
      </Center>
    );
  }

  const { firstName, lastName, role } = profile;
  const config = ROLE_CONFIG[role];
  const hasTabs = role === Role.PANTRY || role === Role.FOODMANUFACTURER;

  return (
    <Box width="100%" p={8}>
      {alertState && (
        <FloatingAlert
          key={alertState.id}
          message={alertState.message}
          status={alertState.status}
          timeout={6000}
        />
      )}
      <Heading textStyle="h1" fontWeight="normal" color="gray.light" mb={6}>
        Profile
      </Heading>

      <Box
        display="flex"
        alignItems="stretch"
        borderRadius="lg"
        borderWidth="1px"
        borderColor="neutral.100"
        overflow="hidden"
        w="100%"
        bg="neutral.50"
      >
        <Box minW={0} flexShrink={1}>
          <ProfileLeftPanel
            name={orgName ?? `${firstName} ${lastName}`}
            roleLabel={config.label}
            initials={getInitials(firstName, lastName)}
            avatarBg={config.avatarBg}
          />
        </Box>

        <Box w="1px" bg="neutral.100" flexShrink={0} />

        <Box p={8} flex={1} bg="white" minW={0}>
          <ProfileAccountInfo
            profile={profile}
            showTabs={hasTabs}
            onSave={handleSave}
            foodManufacturerId={foodManufacturerId}
          />
        </Box>
      </Box>
    </Box>
  );
};

export default ProfilePage;
