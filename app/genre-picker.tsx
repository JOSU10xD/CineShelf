import React from 'react';
import ProfileSetupScreen from './profile-setup';

export default function GenrePickerRoute() {
    return <ProfileSetupScreen initialStep="taste" initialMode="manual" />;
}
