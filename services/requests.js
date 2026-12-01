import AsyncStorage from '@react-native-async-storage/async-storage';
import { db } from '../pages/firebase';

/**
 * Posts a part-time job in the collection/shape the househelp screens listen to, and saves
 * the keys the map / arriving / job screens read. Returns the saved request (with its id).
 */
export const postPartimeRequest = async (user, chores, apartment) => {
  const totalCost = chores.reduce((s, c) => s + (Number(c.price) || 0), 0);
  const requestData = {
    clientData: user,
    jobid: `req_${Date.now()}`,
    clientId: user.id,
    clientName: user.name || [user.firstname, user.lastname].filter(Boolean).join(' '),
    clientEmail: user.email || '',
    phone: user.phone || user.phonenumber || '',
    address: user.address || '',
    apartmentType: apartment || user.apartmentsize || '',
    location: user.location || null,
    requestType: 'Part-time',
    chores,
    totalCost,
    createdAt: Date.now(),
    status: 'pending',
    isjobcompleted: false,
  };
  const docRef = await db.collection('partimeRequest').add(requestData);
  await docRef.update({ id: docRef.id });
  requestData.id = docRef.id;
  await AsyncStorage.multiSet([
    ['chores', JSON.stringify(chores)],
    ['total', `${totalCost}`],
    ['requestdata', JSON.stringify(requestData)],
    ['jobId', docRef.id],
  ]);
  return requestData;
};
