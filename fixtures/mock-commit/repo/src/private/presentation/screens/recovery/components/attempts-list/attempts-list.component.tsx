import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { AttemptsListProps } from './attempts-list.props';

export const AttemptsList = ({ attempts }: AttemptsListProps) => {
  return (
    <ScrollView>
      {attempts.map((attempt) => (
        <View key={attempt.id}>
          <Text>{attempt.label}</Text>
        </View>
      ))}
    </ScrollView>
  );
};
